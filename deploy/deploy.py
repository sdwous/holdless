#!/usr/bin/env python3
"""Deploy deploy/worker.js to Cloudflare Workers via the REST API.
Usage: CF_ACCOUNT_ID=<id> KV_NAMESPACE_ID=<id> python3 deploy/deploy.py [script-name]
Auth: bearer token from CLOUDFLARE_API_TOKEN, or the Muse custom.cloudflare
connector credential when running inside Muse (surrogate swap).
Twilio secrets are NOT set here — add them as Worker secrets afterwards:
  TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER (+ optional LLM key).
"""
import json, os, sys, urllib.error, urllib.request, uuid

ACCOUNT = os.environ["CF_ACCOUNT_ID"]
KV_ID = os.environ.get("KV_NAMESPACE_ID", "")
SCRIPT = sys.argv[1] if len(sys.argv) > 1 else "holdless"
BASE = "https://api.cloudflare.com/client/v4"
HERE = os.path.dirname(os.path.abspath(__file__))


def call(method, path, raw=None, content_type=None, body=None):
    headers = {}
    data = raw
    if body is not None:
        data = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
    if content_type:
        headers["Content-Type"] = content_type
    req = urllib.request.Request(BASE + path, data=data, headers=headers, method=method)
    token = os.environ.get("CLOUDFLARE_API_TOKEN")
    if token:
        req.add_header("Authorization", "Bearer " + token)
    else:  # Muse connector credential (surrogate swapped by the runtime)
        sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
        from dynamic_credentials import add_surrogate_to_request
        add_surrogate_to_request(req, "custom.cloudflare", allowed_hosts=["api.cloudflare.com"])
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *a):
            raise RuntimeError("redirect refused")
    opener = urllib.request.build_opener(NoRedirect())
    try:
        with opener.open(req, timeout=180) as resp:
            raw = resp.read().decode() or "{}"
            return resp.status, json.loads(raw)
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode() or "{}")


def main():
    bindings = [{"type": "plain_text", "name": "PUBLIC_BASE_URL",
                 "text": os.environ.get("PUBLIC_BASE_URL", f"https://{SCRIPT}.fcfs.workers.dev")}]
    if KV_ID:
        bindings.append({"type": "kv_namespace", "name": "STATE", "namespace_id": KV_ID})
    metadata = {"main_module": "worker.js", "bindings": bindings,
                "compatibility_date": "2024-11-01"}
    src = open(os.path.join(HERE, "worker.js"), "rb").read()
    boundary = "----holdless" + uuid.uuid4().hex
    raw = (f"--{boundary}\r\nContent-Disposition: form-data; name=\"metadata\"; "
           f"filename=\"metadata.json\"\r\nContent-Type: application/json\r\n\r\n").encode() \
        + json.dumps(metadata).encode() + b"\r\n" \
        + (f"--{boundary}\r\nContent-Disposition: form-data; name=\"worker.js\"; "
           f"filename=\"worker.js\"\r\nContent-Type: application/javascript+module\r\n\r\n").encode() \
        + src + b"\r\n" + f"--{boundary}--\r\n".encode()
    st, r = call("PUT", f"/accounts/{ACCOUNT}/workers/scripts/{SCRIPT}",
                 raw=raw, content_type=f"multipart/form-data; boundary={boundary}")
    print(json.dumps({"put_status": st, "success": r.get("success"), "errors": r.get("errors")}))
    if st != 200:
        return 1
    st2, r2 = call("POST", f"/accounts/{ACCOUNT}/workers/scripts/{SCRIPT}/subdomain",
                   body={"enabled": True})
    print(json.dumps({"subdomain_status": st2, "result": r2.get("result"), "errors": r2.get("errors")}))
    return 0 if st2 == 200 else 1


if __name__ == "__main__":
    raise SystemExit(main())
