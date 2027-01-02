import base64
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import fetch  # noqa: E402
import run  # noqa: E402


class FakeClient:
    def __init__(self, fetch_jobs=(), convert_jobs=()):
        self._f, self._c = list(fetch_jobs), list(convert_jobs)
        self.sent = []

    def fetch_jobs(self): return self._f
    def convert_jobs(self): return self._c
    def send_fetched(self, supplier_id, **kw): self.sent.append(("fetched", supplier_id, kw))
    def send_converted(self, file_id, **kw): self.sent.append(("converted", file_id, kw))


class RunTests(unittest.TestCase):
    def test_a_failing_supplier_does_not_stop_the_others(self):
        client = FakeClient(fetch_jobs=[{"supplierId": "a", "name": "A"}, {"supplierId": "b", "name": "B"}])

        def fetcher(job):
            if job["supplierId"] == "a":
                raise RuntimeError("Login failed")
            return "b.csv", b"SKU,Qty\n1,2\n"

        counts = run.run_fetch(client, fetcher, log=lambda *_: None)
        self.assertEqual(counts, {"fetched": 1, "failed": 1})
        self.assertEqual(client.sent[0], ("fetched", "a", {"error": "Login failed"}))
        self.assertEqual(client.sent[1][2]["filename"], "b.csv")

    def test_conversion_result_and_error_are_both_sent(self):
        client = FakeClient(convert_jobs=[{"fileId": "1", "name": "X", "filename": "a.pdf"}, {"fileId": "2", "name": "Y", "filename": "b.pdf"}])

        def converter(job, work):
            if job["fileId"] == "2":
                raise ValueError("No table was found in the PDF.")
            return "a-converted.csv", b"Product code,on hand\nA,1\n"

        counts = run.run_convert(client, converter, log=lambda *_: None)
        self.assertEqual(counts, {"converted": 1, "failed": 1})
        self.assertEqual(client.sent[1], ("converted", "2", {"error": "No table was found in the PDF."}))

    def test_main_needs_the_app_settings(self):
        self.assertEqual(run.main(["run.py", "fetch"], env={}), 1)
        self.assertEqual(run.main(["run.py", "nonsense"], env={}), 2)


class FetchTests(unittest.TestCase):
    def test_login_goes_to_a_temporary_secrets_file_and_the_saved_file_is_returned(self):
        seen = {}

        def fake_run(cmd, cwd, env, **kw):
            data_dir = Path(env["STOCK_DATA_DIR"])
            seen["secrets"] = json.loads((data_dir / "secrets.json").read_text())
            folder = data_dir / "incoming" / "birlea"
            folder.mkdir(parents=True)
            (folder / "latest.csv").write_bytes(b"SKU,Qty\nA,1\n")
            seen["dir"] = data_dir
            return subprocess.CompletedProcess(cmd, 0, stdout="ok", stderr="")

        name, data = fetch.fetch_file({"brandId": 80, "credentials": {"username": "u", "password": "p"}}, run=fake_run)
        self.assertEqual((name, data), ("birlea-latest.csv", b"SKU,Qty\nA,1\n"))
        self.assertEqual(seen["secrets"], {"birlea": {"username": "u", "password": "p"}})
        self.assertFalse(seen["dir"].exists(), "the folder holding the login must be removed")

    def test_failures_give_a_short_reason(self):
        def bad(cmd, **kw): return subprocess.CompletedProcess(cmd, 1, stdout="line one\n❌ Birlea login failed", stderr="")
        with self.assertRaisesRegex(fetch.FetchFailed, "login failed"):
            fetch.fetch_file({"brandId": 80}, run=bad)
        with self.assertRaisesRegex(fetch.FetchFailed, "No connector"):
            fetch.fetch_file({"brandId": 9999})

        def slow(cmd, **kw): raise subprocess.TimeoutExpired(cmd, 1)
        with self.assertRaisesRegex(fetch.FetchFailed, "Timed out"):
            fetch.fetch_file({"brandId": 80}, run=slow, timeout=1)

        def nothing(cmd, **kw): return subprocess.CompletedProcess(cmd, 0, stdout="", stderr="")
        with self.assertRaisesRegex(fetch.FetchFailed, "saved no file"):
            fetch.fetch_file({"brandId": 80}, run=nothing)


if __name__ == "__main__":
    unittest.main()
