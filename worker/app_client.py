"""The worker's only way to the app: /api/worker with  Authorization: Bearer <WORKER_SECRET>. Standard library only."""
import base64
import json
import urllib.error
import urllib.request


class AppError(Exception):
    pass


class AppClient:
    def __init__(self, base_url: str, secret: str, shop: str = "", timeout: int = 120):
        if not base_url or not secret:
            raise AppError("APP_URL and WORKER_SECRET must be set.")
        self.base = base_url.rstrip("/")
        self.secret = secret
        self.shop = shop
        self.timeout = timeout

    def _call(self, method: str, query: str, body=None):
        url = f"{self.base}/api/worker?{query}" + (f"&shop={self.shop}" if self.shop else "")
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(url, data=data, method=method, headers={"Authorization": f"Bearer {self.secret}", "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as res:
                return json.loads(res.read().decode() or "{}")
        except urllib.error.HTTPError as e:
            detail = e.read().decode(errors="replace")[:200]
            raise AppError(f"The app answered {e.code}: {detail}")
        except urllib.error.URLError as e:
            raise AppError(f"Could not reach the app: {e.reason}")

    def fetch_jobs(self):
        return self._call("GET", "what=fetch").get("jobs", [])

    def convert_jobs(self):
        return self._call("GET", "what=convert").get("jobs", [])

    def send_fetched(self, supplier_id: str, filename: str = "", content: bytes = b"", error: str = ""):
        part = {"supplierId": supplier_id}
        if error:
            part["error"] = error
        else:
            part.update(filename=filename, base64=base64.b64encode(content).decode())
        return self._call("POST", "what=post", {"fetched": part})

    def send_converted(self, file_id: str, filename: str = "", content: bytes = b"", error: str = "", file_ids=None):
        part = {"fileId": file_id}
        if file_ids:
            part["fileIds"] = list(file_ids)  # the other attachments converted into the same list
        if error:
            part["error"] = error
        else:
            part.update(filename=filename, base64=base64.b64encode(content).decode())
        return self._call("POST", "what=post", {"converted": part})
