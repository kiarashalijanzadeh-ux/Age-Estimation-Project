"""Celebrity look-alike index (local only).

Embeds every photo in static/celebrity with UniFace's ArcFace model once and caches the vectors, then ranks celebrities by
cosine similarity to an uploaded face. The cache is written to data/ and to the user's home folder (~/.aurel_age), so a new
copy of the project reuses it instead of rebuilding. It is rebuilt only when the photos in static/celebrity change.
"""
from __future__ import annotations

import hashlib
import inspect
import json
import logging
import threading
import time
from pathlib import Path
from typing import Any, Callable

import numpy as np

BASE_DIR = Path(__file__).resolve().parent
IMG_DIR = BASE_DIR / "static" / "celebrity"
NAMES_FILE = BASE_DIR / "data" / "celebrity_names.json"
CACHE_FILES = [BASE_DIR / "data" / "celebrity_embeddings.npz"]
try:
    CACHE_FILES.append(Path.home() / ".aurel_age" / "celebrity_embeddings.npz")
except RuntimeError:  # no home folder available: the project copy is enough
    pass
LOGGER = logging.getLogger("aurel.celebrity")

STATE: dict[str, Any] = {"ready": False, "building": False, "done": 0, "total": 0, "eta": None, "error": None}
_INDEX: dict[str, Any] = {}
_LOCK = threading.Lock()


def _listing() -> list[str]:
    return sorted(p.name for p in IMG_DIR.glob("*.jpg"))


def _signature() -> str:
    """Fingerprint of the photo set (names + sizes): the cache is valid only for exactly these photos."""
    digest = hashlib.sha1()
    for path in sorted(IMG_DIR.glob("*.jpg")):
        digest.update(f"{path.name}:{path.stat().st_size};".encode())
    return digest.hexdigest()


def _slug(filename: str) -> str:  # "anne-marie_1.jpg" -> "anne-marie"
    return filename.rsplit("_", 1)[0]


def _area(face: Any) -> float:
    try:
        x1, y1, x2, y2 = (float(v) for v in face.bbox[:4])
        return max(0.0, x2 - x1) * max(0.0, y2 - y1)
    except (AttributeError, TypeError, ValueError, IndexError):
        return 0.0


def embed_face(image: np.ndarray, detector: Any, recognizer: Any) -> np.ndarray | None:
    """Return the L2-normalised ArcFace embedding of the largest face, or None if no face is found."""
    faces = detector.detect(image)
    if not faces:
        return None
    face = max(faces, key=_area)
    landmarks = getattr(face, "landmarks", None)
    if landmarks is None and isinstance(face, dict):
        landmarks = face.get("landmarks")
    embed = getattr(recognizer, "get_normalized_embedding", None) or recognizer.get_embedding
    vector = np.asarray(embed(image, landmarks), dtype=np.float32).reshape(-1)
    norm = float(np.linalg.norm(vector))
    return vector / norm if norm else None


def _valid(data: Any) -> bool:
    if "signature" in data.files:
        return str(data["signature"]) == _signature()
    return "listing" in data.files and [str(f) for f in data["listing"]] == _listing()  # caches written by earlier versions


def _load() -> bool:
    for path in CACHE_FILES:
        try:
            if not path.exists():
                continue
            data = np.load(path, allow_pickle=False)
            if not _valid(data):
                continue
            names = json.loads(NAMES_FILE.read_text(encoding="utf-8")) if NAMES_FILE.exists() else {}
            _INDEX.update(emb=data["emb"].astype(np.float32), files=[str(f) for f in data["files"]], names=names)
            return True
        except Exception:  # unreadable or foreign cache: try the next one, or rebuild
            LOGGER.warning("Ignoring unreadable celebrity cache: %s", path)
    return False


def _read_image(path: Path) -> np.ndarray | None:
    import cv2

    if str(path).isascii():
        return cv2.imread(str(path))
    try:  # cv2.imread cannot open non-ASCII Windows paths (e.g. a Persian folder name): decode the bytes instead
        data = np.fromfile(str(path), dtype=np.uint8)
        return cv2.imdecode(data, cv2.IMREAD_COLOR) if data.size else None
    except OSError:
        return None


def _fast_detector() -> Any | None:
    """A RetinaFace sized for the 256-px celebrity crops (much cheaper than the default 640-px input); None if unsupported."""
    try:
        from uniface import RetinaFace

        if "input_size" in inspect.signature(RetinaFace).parameters:
            return RetinaFace(input_size=(320, 320))
    except Exception:
        LOGGER.info("Light detector unavailable; the default detector is used for the celebrity photos.")
    return None


def _build(detector: Any, recognizer: Any) -> None:
    import cv2

    files = _listing()
    total, started = len(files), time.time()
    STATE.update(total=total, done=0, eta=None)
    fast = _fast_detector()
    vectors, kept, unreadable, no_face = [], [], 0, 0
    for i, name in enumerate(files):
        image = _read_image(IMG_DIR / name)
        if image is None:
            unreadable += 1
        else:
            pad = image.shape[0] // 4  # the photos are tight crops; extra border helps the detector
            image = cv2.copyMakeBorder(image, pad, pad, pad, pad, cv2.BORDER_REPLICATE)
            vector = None
            if fast is not None:
                try:
                    vector = embed_face(image, fast, recognizer)
                except Exception:  # not usable on this install: continue with the default detector only
                    fast = None
            if vector is None:
                try:
                    vector = embed_face(image, detector, recognizer)
                except Exception:  # a single unreadable photo must not stop the build
                    vector = None
            if vector is None:
                no_face += 1
            else:
                vectors.append(vector)
                kept.append(name)
        STATE["done"] = i + 1
        if i >= 9:
            STATE["eta"] = int((time.time() - started) / (i + 1) * (total - i - 1))
    if not vectors:
        raise RuntimeError(f"No celebrity photo could be embedded ({unreadable} unreadable, {no_face} without a detected face, {total} found in static/celebrity).")
    arrays = {"emb": np.stack(vectors), "files": np.array(kept), "listing": np.array(files), "signature": np.array(_signature())}
    for path in CACHE_FILES:
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            np.savez_compressed(path, **arrays)
        except OSError:
            LOGGER.warning("Could not write the celebrity cache to %s", path)
    LOGGER.info("Celebrity index built: %d photos in %.0f s", len(vectors), time.time() - started)


def ensure(make_models: Callable[[], tuple[Any, Any]]) -> dict[str, Any]:
    """Load the cached index, or build it in a background thread on first use."""
    with _LOCK:
        if STATE["ready"] or STATE["building"] or STATE["error"]:  # after a failure wait for a restart instead of rebuilding on every poll
            return STATE
        if _load():
            STATE["ready"] = True
            return STATE
        STATE.update(building=True, error=None)

    def work() -> None:
        try:
            detector, recognizer = make_models()
            _build(detector, recognizer)
            if not _load():
                raise RuntimeError("The celebrity index could not be loaded after building.")
            STATE["ready"] = True
        except Exception as exc:  # reported to the page through /api/celebrity-match/status
            STATE["error"] = f"{type(exc).__name__}: {exc}"[:300]
        finally:
            STATE["building"] = False

    threading.Thread(target=work, daemon=True).start()
    return STATE


def top_matches(query: np.ndarray, count: int = 3) -> list[dict[str, Any]]:
    """Rank celebrities by their best-matching photo (cosine similarity on normalised vectors)."""
    sims = _INDEX["emb"] @ query
    best: dict[str, tuple[float, str]] = {}
    for sim, filename in zip(sims.tolist(), _INDEX["files"]):
        slug = _slug(filename)
        if slug not in best or sim > best[slug][0]:
            best[slug] = (sim, filename)
    ranked = sorted(best.items(), key=lambda item: -item[1][0])[:count]
    return [
        {"rank": i + 1, "name": _INDEX["names"].get(slug, slug.replace("-", " ").title()), "photo": f"/static/celebrity/{filename}"}
        for i, (slug, (_, filename)) in enumerate(ranked)
    ]
