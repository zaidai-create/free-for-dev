"""The orchestrator saves each task's AI calls, and a missing usage table never fails a task."""

from app.agents.orchestrator import _save_usage
from app.agents.store import StoreError

TASK = {"id": "t1", "client_id": "c1", "agent": "cfo_intelligence", "created_by": "u1"}
CALL = {
    "provider": "gemini",
    "model": "m",
    "purpose": "classify_question",
    "input_tokens": 5,
    "output_tokens": 1,
    "ok": True,
}


class FakeProvider:
    name = "gemini"

    def __init__(self, calls):
        self.usage = list(calls)


class FakeStore:
    def __init__(self, fail: bool = False):
        self.fail = fail
        self.inserted: list = []
        self.logged: list = []

    def insert(self, table, rows, **_):
        if self.fail:
            raise StoreError("POST /rest/v1/ai_usage: 404 relation does not exist")
        self.inserted.append((table, rows))
        return rows

    def log(self, task, message, level="info", **data):
        self.logged.append((message, level, data))


def test_calls_are_saved_with_the_task_and_cleared():
    store, provider = FakeStore(), FakeProvider([CALL, {**CALL, "ok": False}])
    _save_usage(store, provider, TASK)
    table, rows = store.inserted[0]
    assert table == "ai_usage" and len(rows) == 2
    assert rows[0] | {} == {**CALL, "client_id": "c1", "task_id": "t1", "agent": "cfo_intelligence", "created_by": "u1"}
    assert provider.usage == []
    _save_usage(store, provider, TASK)
    assert len(store.inserted) == 1  # nothing new to save


def test_a_database_without_the_usage_table_loses_only_the_count():
    store, provider = FakeStore(fail=True), FakeProvider([CALL])
    _save_usage(store, provider, TASK)
    assert store.logged[0][:2] == ("AI use was not recorded", "warning")
    assert provider.usage == []
