"""The agent worker: claims queued tasks one at a time and runs them.

uv run python -m app.worker            # keep running (production)
uv run python -m app.worker --drain    # run until the queue is empty, then stop
"""

import argparse
import logging
import time

from app.agents.llm import get_provider
from app.agents.orchestrator import run_task
from app.agents.store import Store
from app.config import get_settings

log = logging.getLogger("finops.worker")


def drain(store: Store, limit: int = 10_000) -> int:
    provider = get_provider()
    done = 0
    while done < limit:
        claimed = store.rpc("claim_agent_task")
        if not claimed:
            break
        task = claimed[0]
        status = run_task(store, provider, task)
        log.info("%s %s -> %s", task["agent"], task["id"], status)
        done += 1
    return done


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--drain", action="store_true", help="stop when the queue is empty")
    parser.add_argument("--poll", type=float, default=2.0, help="seconds between queue checks")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")
    # One line per task is enough; the HTTP client would otherwise log every queue poll.
    logging.getLogger("httpx").setLevel(logging.WARNING)

    store = Store(get_settings())
    log.info("Agent worker started with the %s provider", get_provider().name)
    if args.drain:
        log.info("Processed %d tasks", drain(store))
        return
    while True:
        if drain(store, limit=50) == 0:
            time.sleep(args.poll)


if __name__ == "__main__":
    main()
