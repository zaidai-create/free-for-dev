"""Lets the web app wake the agent worker when it queues work, on hosts that sleep idle services.

POST /internal/drain processes queued tasks and answers when the queue is empty (or after a
limit). It needs the shared drain token; without one configured the route does not exist.
Nothing here widens access: each task was already checked by the database when it was queued.
"""

import hmac
import logging
import threading

from fastapi import APIRouter, Header, HTTPException

from app.agents.store import Store
from app.config import get_settings

router = APIRouter(tags=["worker"], include_in_schema=False)
log = logging.getLogger("finops.worker")
_running = threading.Lock()


@router.post("/internal/drain")
def drain_queue(x_drain_token: str = Header(default="")) -> dict[str, int | bool]:
    settings = get_settings()
    expected = settings.drain_token.get_secret_value() if settings.drain_token else ""
    if not expected or not hmac.compare_digest(x_drain_token.encode(), expected.encode()):
        raise HTTPException(status_code=404)
    if not _running.acquire(blocking=False):
        return {"processed": 0, "already_running": True}
    try:
        from app.worker import drain  # imported here: the HTTP API must start without the worker's key

        processed = drain(Store(settings), limit=50)
        log.info("Drained %d tasks", processed)
        return {"processed": processed, "already_running": False}
    finally:
        _running.release()
