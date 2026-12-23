"""Pictures and drawings you upload (plans, room photos), kept in the config folder and shown only to signed-in people."""
from __future__ import annotations

import re
import uuid
from pathlib import Path

from aiohttp import web

from homeassistant.components.http import HomeAssistantView, KEY_HASS

from .const import MAX_UPLOAD, UPLOAD_DIR

ALLOWED = {".png", ".jpg", ".jpeg", ".webp", ".pdf", ".dxf", ".glb"}
NAME = re.compile(r"^[a-f0-9]{16}\.[a-z0-9]{2,4}$")


def folder(hass) -> Path:
    return Path(hass.config.path(UPLOAD_DIR))


class UploadView(HomeAssistantView):
    url = "/api/roost_atelier/upload"
    name = "api:roost_atelier:upload"

    async def post(self, request: web.Request) -> web.Response:
        hass = request.app[KEY_HASS]
        if not request["hass_user"].is_admin:
            return web.Response(status=403)
        reader = await request.multipart()
        part = await reader.next()
        if part is None or not part.filename:
            return web.Response(status=400, text="No file")
        ext = Path(part.filename).suffix.lower()
        if ext not in ALLOWED:
            return web.Response(status=400, text="This kind of file is not supported")
        data = bytearray()
        while chunk := await part.read_chunk():
            data.extend(chunk)
            if len(data) > MAX_UPLOAD:
                return web.Response(status=413, text="The file is too large")
        name = f"{uuid.uuid4().hex[:16]}{ext}"

        def write() -> None:
            folder(hass).mkdir(parents=True, exist_ok=True)
            (folder(hass) / name).write_bytes(bytes(data))

        await hass.async_add_executor_job(write)
        return self.json({"file": name})


class FileView(HomeAssistantView):
    url = "/api/roost_atelier/file/{name}"
    name = "api:roost_atelier:file"

    async def get(self, request: web.Request, name: str) -> web.StreamResponse:
        hass = request.app[KEY_HASS]
        if not NAME.match(name):
            return web.Response(status=404)
        path = folder(hass) / name
        if not await hass.async_add_executor_job(path.is_file):
            return web.Response(status=404)
        return web.FileResponse(path, headers={"X-Content-Type-Options": "nosniff"})


BAKE_KEY = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
MAX_BAKE = 200 * 1024 * 1024


class BakeView(HomeAssistantView):
    """The baked light of a home: made once on a computer, shared with every screen (stored compressed)."""

    url = "/api/roost_atelier/bake/{key}"
    name = "api:roost_atelier:bake"

    def _path(self, hass, key: str) -> Path:
        return folder(hass) / "light" / f"{key}.rab.gz"

    async def get(self, request: web.Request, key: str) -> web.StreamResponse:
        hass = request.app[KEY_HASS]
        if not BAKE_KEY.match(key):
            return web.Response(status=400)
        path = self._path(hass, key)
        try:
            st = await hass.async_add_executor_job(path.stat)
        except OSError:
            return web.Response(status=404)
        # the light is several MB: a screen that already has this exact file is told to keep it
        tag = f'"{st.st_mtime_ns:x}-{st.st_size:x}"'
        head = {"Cache-Control": "private, no-cache", "ETag": tag}
        if request.headers.get("If-None-Match") == tag:
            return web.Response(status=304, headers=head)
        data = await hass.async_add_executor_job(path.read_bytes)
        return web.Response(body=data, content_type="application/octet-stream", headers={**head, "Content-Encoding": "gzip"})

    async def post(self, request: web.Request, key: str) -> web.Response:
        hass = request.app[KEY_HASS]
        if not request["hass_user"].is_admin:
            return web.Response(status=403)
        if not BAKE_KEY.match(key):
            return web.Response(status=400)
        body = await request.read()
        if not body or len(body) > MAX_BAKE:
            return web.Response(status=400, text="Not a light file")
        path = self._path(hass, key)

        def write() -> int | None:
            import gzip
            import zlib

            if body[:2] == b"\x1f\x8b":
                # sent already squeezed: check what is inside (and how big it gets) before keeping it
                d = zlib.decompressobj(16 + zlib.MAX_WBITS)
                data, head, size = body, b"", 0
                try:
                    while data:
                        chunk = d.decompress(data, 1 << 20)
                        data = d.unconsumed_tail
                        head = head or chunk[:4]
                        size += len(chunk)
                        if size > MAX_BAKE:
                            return None
                    size += len(d.flush())
                except zlib.error:
                    return None
                if head not in (b"RAB1", b"RAB2") or not d.eof or size > MAX_BAKE:
                    return None
                packed = body
            else:
                if body[:4] not in (b"RAB1", b"RAB2"):
                    return None
                packed = gzip.compress(body, compresslevel=9)
            path.parent.mkdir(parents=True, exist_ok=True)
            tmp = path.with_suffix(".tmp")
            tmp.write_bytes(packed)
            tmp.replace(path)
            return len(packed)

        size = await hass.async_add_executor_job(write)
        if size is None:
            return web.Response(status=400, text="Not a light file")
        return web.json_response({"stored": size})


PHOTO_KEY = re.compile(r"^[A-Za-z0-9_-]{1,80}$")


class PhotoView(HomeAssistantView):
    """Room photos the integration makes by itself (realistic render cleaned by the local AI)."""

    url = "/api/roost_atelier/photo/{key}"
    name = "api:roost_atelier:photo"

    async def get(self, request: web.Request, key: str) -> web.StreamResponse:
        hass = request.app[KEY_HASS]
        if not PHOTO_KEY.match(key):
            return web.Response(status=400)
        path = folder(hass) / "photos" / f"{key}.jpg"
        if not await hass.async_add_executor_job(path.is_file):
            return web.Response(status=404)
        return web.FileResponse(path, headers={"Cache-Control": "private, no-cache", "X-Content-Type-Options": "nosniff"})

    async def post(self, request: web.Request, key: str) -> web.Response:
        hass = request.app[KEY_HASS]
        if not request["hass_user"].is_admin:
            return web.Response(status=403)
        if not PHOTO_KEY.match(key):
            return web.Response(status=400)
        body = await request.read()
        if not body or len(body) > MAX_UPLOAD or body[:2] != b"\xff\xd8":
            return web.Response(status=400, text="Not a photo")
        path = folder(hass) / "photos" / f"{key}.jpg"

        def write() -> None:
            path.parent.mkdir(parents=True, exist_ok=True)
            tmp = path.with_suffix(".tmp")
            tmp.write_bytes(body)
            tmp.replace(path)

        await hass.async_add_executor_job(write)
        return web.json_response({"ok": True})


MAX_RENDER = 400 * 1024 * 1024


class RenderView(HomeAssistantView):
    """Finished renders (still pictures and walk-throughs), kept as raw light layers so every screen can show
    them by day, at sunset or at night, with the lights as they really are."""

    url = "/api/roost_atelier/render/{key}"
    name = "api:roost_atelier:render"

    def _path(self, hass, key: str) -> Path:
        return folder(hass) / "renders" / f"{key}.rrn"

    async def get(self, request: web.Request, key: str) -> web.StreamResponse:
        hass = request.app[KEY_HASS]
        if not PHOTO_KEY.match(key):
            return web.Response(status=400)
        path = self._path(hass, key)
        if not await hass.async_add_executor_job(path.is_file):
            return web.Response(status=404)
        return web.FileResponse(path, headers={"Cache-Control": "private, no-cache", "Content-Type": "application/octet-stream", "X-Content-Type-Options": "nosniff"})

    async def post(self, request: web.Request, key: str) -> web.Response:
        hass = request.app[KEY_HASS]
        if not request["hass_user"].is_admin:
            return web.Response(status=403)
        if not PHOTO_KEY.match(key):
            return web.Response(status=400)
        if (request.content_length or 0) > MAX_RENDER:
            return web.Response(status=413)
        path = self._path(hass, key)
        tmp = path.with_suffix(".tmp")
        await hass.async_add_executor_job(lambda: path.parent.mkdir(parents=True, exist_ok=True))
        # written as it arrives (a walk-through can be large), then checked and put in place
        size = 0
        f = await hass.async_add_executor_job(tmp.open, "wb")
        try:
            async for chunk in request.content.iter_chunked(1 << 20):
                size += len(chunk)
                if size > MAX_RENDER:
                    raise ValueError("too large")
                await hass.async_add_executor_job(f.write, chunk)
        except ValueError:
            await hass.async_add_executor_job(f.close)
            await hass.async_add_executor_job(tmp.unlink)
            return web.Response(status=413)
        await hass.async_add_executor_job(f.close)
        head = await hass.async_add_executor_job(lambda: tmp.read_bytes()[:4] if tmp.stat().st_size >= 8 else b"")
        if head != b"RRN1":
            await hass.async_add_executor_job(tmp.unlink)
            return web.Response(status=400, text="Not a render")
        await hass.async_add_executor_job(tmp.replace, path)
        return web.json_response({"stored": size})

    async def delete(self, request: web.Request, key: str) -> web.Response:
        hass = request.app[KEY_HASS]
        if not request["hass_user"].is_admin:
            return web.Response(status=403)
        if not PHOTO_KEY.match(key):
            return web.Response(status=400)
        path = self._path(hass, key)
        await hass.async_add_executor_job(lambda: path.unlink(missing_ok=True))
        return web.json_response({"ok": True})


class RenderListView(HomeAssistantView):
    """The renders of one home."""

    url = "/api/roost_atelier/renders/{plan}"
    name = "api:roost_atelier:renders"

    async def get(self, request: web.Request, plan: str) -> web.Response:
        hass = request.app[KEY_HASS]
        if not PHOTO_KEY.match(plan):
            return web.Response(status=400)

        def scan() -> list[dict]:
            base = folder(hass) / "renders"
            if not base.is_dir():
                return []
            return [{"key": p.stem, "size": p.stat().st_size, "updated": p.stat().st_mtime} for p in sorted(base.glob(f"{plan}_*.rrn"))]

        return web.json_response(await hass.async_add_executor_job(scan))


def list_photos(hass, prefix: str) -> list[dict]:
    base = folder(hass) / "photos"
    if not base.is_dir():
        return []
    out = []
    for p in sorted(base.glob(f"{prefix}*.jpg")):
        out.append({"key": p.stem, "updated": p.stat().st_mtime})
    return out


def cleanup(hass, used: set[str], plan_ids: set[str]) -> dict[str, int]:
    """Remove what no home needs any more: uploads nothing points at (older than a day), and the light
    and photos of homes that are gone. Returns how many files were removed and how much space came back."""
    import time

    base = folder(hass)
    if not base.is_dir():
        return {"files": 0, "bytes": 0}
    removed, freed, day_ago = 0, 0, time.time() - 86400

    def drop(p: Path) -> None:
        nonlocal removed, freed
        try:
            size = p.stat().st_size
            p.unlink()
            removed += 1
            freed += size
        except OSError:
            pass

    for p in base.iterdir():
        if p.is_file() and NAME.match(p.name) and p.name not in used and p.stat().st_mtime < day_ago:
            drop(p)
    # copies earlier versions left in the media folder after "Read a photo" with Home Assistant's AI
    media = hass.config.media_dirs.get("local")
    shown = Path(media) / "roost_atelier" if media else None
    if shown and shown.is_dir():
        for p in shown.iterdir():
            if p.is_file() and NAME.match(p.name) and p.stat().st_mtime < day_ago:
                drop(p)
    for sub, suffix in (("light", ".rab.gz"), ("photos", ".jpg"), ("renders", ".rrn")):
        d = base / sub
        if not d.is_dir():
            continue
        for p in d.iterdir():
            if not p.is_file():
                continue
            if p.suffix == ".tmp":
                drop(p)
                continue
            owner = p.name[: -len(suffix)].split("_", 1)[0] if p.name.endswith(suffix) else ""
            if owner and owner != "local" and owner not in plan_ids:
                drop(p)
    return {"files": removed, "bytes": freed}
