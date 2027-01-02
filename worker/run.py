"""The stock fetch worker. Run on a timer (GitHub Actions, see .github/workflows/stock-worker.yml):

    python worker/run.py [fetch|convert|all]

APP_URL and WORKER_SECRET come from the environment (never written to a file). `fetch` collects the files of the suppliers the app says are due;
`convert` turns PDFs, old .xls and own-layout files into the standard CSV. Every result, good or bad, is sent back to the app."""
import os
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from app_client import AppClient, AppError  # noqa: E402


def run_fetch(client, fetcher, log=print) -> dict:
    counts = {"fetched": 0, "failed": 0}
    for job in client.fetch_jobs():
        name = job.get("name", job.get("supplierId"))
        try:
            filename, content = fetcher(job)
            client.send_fetched(job["supplierId"], filename=filename, content=content)
            counts["fetched"] += 1
            log(f"fetched {name}: {filename} ({len(content):,} bytes)")
        except Exception as e:  # one supplier failing must not stop the others
            client.send_fetched(job["supplierId"], error=str(e)[:240] or e.__class__.__name__)
            counts["failed"] += 1
            log(f"FAILED {name}: {e}")
    return counts


def run_convert(client, converter, log=print) -> dict:
    counts = {"converted": 0, "failed": 0}
    for job in client.convert_jobs():
        name = f"{job.get('name')} / {job.get('filename')}"
        try:
            with tempfile.TemporaryDirectory(prefix="stockconv-") as work:
                filename, content = converter(job, Path(work))
            client.send_converted(job["fileId"], filename=filename, content=content, file_ids=[g["fileId"] for g in job.get("group", [])])
            counts["converted"] += 1
            log(f"converted {name}")
        except Exception as e:
            client.send_converted(job["fileId"], error=str(e)[:240] or e.__class__.__name__)
            counts["failed"] += 1
            log(f"FAILED {name}: {e}")
    return counts


def main(argv, env=os.environ) -> int:
    what = argv[1] if len(argv) > 1 else "all"
    if what not in ("fetch", "convert", "all"):
        print("Use: run.py [fetch|convert|all]")
        return 2
    try:
        client = AppClient(env.get("APP_URL", ""), env.get("WORKER_SECRET", ""), env.get("SHOP", ""))
        if what in ("fetch", "all"):
            from fetch import fetch_file
            run_fetch(client, fetch_file)
        if what in ("convert", "all"):
            from convert import convert_file
            run_convert(client, convert_file)
    except AppError as e:
        print(f"The app could not be reached or refused the worker: {e}")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
