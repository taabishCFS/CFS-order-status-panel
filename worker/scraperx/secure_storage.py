"""The worker's stand-in for CFS ScraperX's Windows-only secure_storage.py.

ScraperX encrypts its saved logins and resume cache with Windows DPAPI. The worker runs on Linux, and everything it writes (the login file, the
resume cache) lives in a temporary folder that is deleted when the run ends, so plain JSON is used here and nothing is kept.
"""
import json
from pathlib import Path


def save_secure(path, data):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data), encoding="utf-8")


def load_secure(path, migrate=False):
    path = Path(path)
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
