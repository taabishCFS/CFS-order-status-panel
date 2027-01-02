"""Runs the old stock tool's connector for one brand (each is its own script) with the login the app hands over, and returns the file it saved."""
import glob
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent / "stock_tool"

# brand id -> connectors/<module>.py (from the old tool's pipeline.CONNECTOR_BRANDS)
CONNECTOR_BRANDS = {
    315: "beehive", 22: "annaghmore", 1: "baumhaus", 60: "bentley_designs", 80: "birlea", 291: "bombay", 280: "core_products", 188: "furniture_to_go",
    8: "furniture_now", 330: "ginery_colomer", 34: "homestyle_gb", 75: "indian_hub", 28: "limelight_beds", 109: "maison_reproductions", 79: "shankar",
    326: "timber_art_design", 304: "time_living", 91: "willis_and_gambier", 296: "universal_furniture", 212: "richmond",
}
TIMEOUT_SECONDS = 240


class FetchFailed(Exception):
    pass


def fetch_file(job: dict, run=subprocess.run, timeout: int = TIMEOUT_SECONDS):
    """Returns (filename, bytes) or raises FetchFailed with a short reason. The login only ever lives in a temporary folder that is removed afterwards."""
    module = CONNECTOR_BRANDS.get(int(job.get("brandId") or 0))
    if not module:
        import scrape  # the ScraperX scrapers (Dutch Imports, House Nordic, Jolipa, Livingfurn, Garden Trading, Libra)
        if scrape.brand_key(job):
            try:
                return scrape.scrape_file(job, run=run, timeout=timeout if timeout != TIMEOUT_SECONDS else scrape.TIMEOUT_SECONDS)
            except scrape.ScrapeFailed as e:
                raise FetchFailed(str(e))
        raise FetchFailed(f"No connector for brand {job.get('brandId')} yet.")
    script = ROOT / "connectors" / f"{module}.py"
    with tempfile.TemporaryDirectory(prefix="stockfetch-") as data_dir:
        Path(data_dir, "secrets.json").write_text(json.dumps({module: job.get("credentials") or {}}), encoding="utf-8")
        env = {**os.environ, "PYTHONIOENCODING": "utf-8", "STOCK_DATA_DIR": data_dir}
        try:
            res = run([sys.executable, str(script)], cwd=str(ROOT), capture_output=True, text=True, encoding="utf-8", errors="replace", env=env, timeout=timeout)
        except subprocess.TimeoutExpired:
            raise FetchFailed(f"Timed out after {timeout} seconds.")
        if res.returncode != 0:
            lines = (res.stdout or "").strip().splitlines() or (res.stderr or "").strip().splitlines() or [f"exit code {res.returncode}"]
            raise FetchFailed(lines[-1][:240])
        found = glob.glob(str(Path(data_dir) / "incoming" / module / "latest.*"))
        if not found:
            raise FetchFailed("The connector finished but saved no file.")
        path = Path(found[0])
        data = path.read_bytes()
        if not data.strip():
            raise FetchFailed("The supplier's file was empty.")
        return f"{module}-{path.name}", data
