"""Copies the uploaded files in Supabase Storage to a folder, and from a folder into a project.

The database backup holds each file's row in storage.objects but not the file itself, so the
documents clients upload need this as well. Called by scripts/backup.sh and scripts/restore.sh.

  cd apps/api
  uv run python ../../scripts/storage_files.py backup  <folder>   # SUPABASE_URL, SUPABASE_SECRET_KEY
  uv run python ../../scripts/storage_files.py restore <folder>   # TARGET_SUPABASE_URL, TARGET_SUPABASE_SECRET_KEY

backup writes <folder>/buckets.json, <folder>/manifest.json (bucket, path, size, sha256, type)
and <folder>/files/<bucket>/<path>. restore checks every file against the manifest first, creates
missing buckets, uploads each file (replacing one at the same path), then lists the target and
fails unless every file is there with the right size. Restore reads separate TARGET_ variables so
a shell set up for the backup cannot write by mistake.
"""

from __future__ import annotations

import hashlib
import json
import os
import sys
import time
from pathlib import Path
from typing import Any
from urllib.parse import quote

import httpx

PAGE = 1000
TRIES = 4


def _client(url_var: str, key_var: str) -> httpx.Client:
    url = os.environ.get(url_var, "").rstrip("/")
    key = os.environ.get(key_var, "")
    if not url or not key:
        sys.exit(f"Set {url_var} and {key_var}.")
    return httpx.Client(
        base_url=f"{url}/storage/v1",
        headers={"apikey": key, "Authorization": f"Bearer {key}"},
        timeout=120,
    )


def _send(c: httpx.Client, method: str, path: str, **kw: Any) -> httpx.Response:
    """Retries network errors and 5xx answers; anything else is returned for the caller to judge."""
    for attempt in range(TRIES):
        try:
            r = c.request(method, path, **kw)
        except httpx.TransportError:
            if attempt == TRIES - 1:
                raise
        else:
            if r.status_code < 500 or attempt == TRIES - 1:
                return r
        time.sleep(2**attempt)
    raise AssertionError("unreachable")


def _ok(r: httpx.Response, what: str) -> httpx.Response:
    if r.is_error:
        sys.exit(f"{what} failed: HTTP {r.status_code} {r.text[:300]}")
    return r


def _object_url(bucket: str, path: str) -> str:
    return f"/object/{quote(bucket, safe='')}/{quote(path, safe='/')}"


def _list(c: httpx.Client, bucket: str, folder: str = "") -> list[dict[str, Any]]:
    """Every file under folder, depth first. Folders come back from the API with no id."""
    files: list[dict[str, Any]] = []
    offset = 0
    while True:
        body = {"prefix": folder, "limit": PAGE, "offset": offset, "sortBy": {"column": "name", "order": "asc"}}
        items = _ok(
            _send(c, "POST", f"/object/list/{quote(bucket, safe='')}", json=body), f"Listing {bucket}/{folder}"
        ).json()
        for item in items:
            path = f"{folder}/{item['name']}" if folder else item["name"]
            if item.get("id") is None:
                files += _list(c, bucket, path)
            else:
                meta = item.get("metadata") or {}
                files.append({"bucket": bucket, "path": path, "size": meta.get("size"), "type": meta.get("mimetype")})
        if len(items) < PAGE:
            return files
        offset += PAGE


def _local(root: Path, bucket: str, path: str) -> Path:
    target = (root / "files" / bucket / path).resolve()
    if not target.is_relative_to((root / "files").resolve()) or ".." in path.split("/"):
        sys.exit(f"Refusing an unsafe path: {bucket}/{path}")
    return target


def backup(root: Path) -> None:
    c = _client("SUPABASE_URL", "SUPABASE_SECRET_KEY")
    buckets = _ok(_send(c, "GET", "/bucket"), "Listing buckets").json()
    root.mkdir(parents=True, exist_ok=True)
    (root / "buckets.json").write_text(json.dumps(buckets, indent=2, sort_keys=True))
    manifest: list[dict[str, Any]] = []
    for b in buckets:
        for f in _list(c, b["id"]):
            data = _ok(
                _send(c, "GET", _object_url(f["bucket"], f["path"])), f"Downloading {f['bucket']}/{f['path']}"
            ).content
            dest = _local(root, f["bucket"], f["path"])
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(data)
            manifest.append({**f, "size": len(data), "sha256": hashlib.sha256(data).hexdigest()})
            if len(manifest) % 50 == 0:
                print(f"  {len(manifest)} files")
    (root / "manifest.json").write_text(json.dumps(manifest, indent=2, sort_keys=True))
    total = sum(f["size"] for f in manifest)
    print(f"  {len(manifest)} files, {total:,} bytes, from {len(buckets)} bucket(s)")


def restore(root: Path) -> None:
    manifest: list[dict[str, Any]] = json.loads((root / "manifest.json").read_text())
    buckets: list[dict[str, Any]] = json.loads((root / "buckets.json").read_text())
    for f in manifest:
        data = _local(root, f["bucket"], f["path"]).read_bytes()
        if hashlib.sha256(data).hexdigest() != f["sha256"]:
            sys.exit(f"{f['bucket']}/{f['path']} does not match the manifest; the backup is damaged.")

    c = _client("TARGET_SUPABASE_URL", "TARGET_SUPABASE_SECRET_KEY")
    present = {b["id"] for b in _ok(_send(c, "GET", "/bucket"), "Listing target buckets").json()}
    for b in buckets:
        if b["id"] not in present:
            keep = ("id", "name", "public", "file_size_limit", "allowed_mime_types")
            _ok(_send(c, "POST", "/bucket", json={k: b.get(k) for k in keep}), f"Creating bucket {b['id']}")
            print(f"  created bucket {b['id']}")

    for n, f in enumerate(manifest, 1):
        data = _local(root, f["bucket"], f["path"]).read_bytes()
        headers = {"content-type": f.get("type") or "application/octet-stream", "x-upsert": "true"}
        _ok(
            _send(c, "POST", _object_url(f["bucket"], f["path"]), content=data, headers=headers),
            f"Uploading {f['bucket']}/{f['path']}",
        )
        if n % 50 == 0:
            print(f"  {n} of {len(manifest)} files")

    arrived = {(f["bucket"], f["path"]): f["size"] for b in buckets for f in _list(c, b["id"])}
    wrong = [f"{f['bucket']}/{f['path']}" for f in manifest if arrived.get((f["bucket"], f["path"])) != f["size"]]
    if wrong:
        sys.exit(f"{len(wrong)} file(s) missing or the wrong size after upload, e.g. {wrong[:3]}")
    print(f"  {len(manifest)} files restored and checked")


if __name__ == "__main__":
    if len(sys.argv) != 3 or sys.argv[1] not in {"backup", "restore"}:
        sys.exit(__doc__)
    {"backup": backup, "restore": restore}[sys.argv[1]](Path(sys.argv[2]))
