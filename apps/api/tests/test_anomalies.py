"""Rule-based checks for unusual entries in the Audit Evidence package."""

from app.agents.anomalies import find_anomalies


def entry(
    id_: str, day: str, paisa: int, doc: str | None = None, status: str = "posted", reversal_of: str | None = None
):
    return {
        "id": id_,
        "entry_date": day,
        "memo": f"Entry {id_}",
        "total_paisa": paisa,
        "status": status,
        "source_document_id": doc,
        "reversal_of": reversal_of,
    }


def rules(findings: list[dict]) -> list[tuple[str, str]]:
    return [(f["entry_id"], f["rule"]) for f in findings]


def test_round_sums_from_one_lakh_in_ten_thousands():
    found = find_anomalies(
        [
            entry("a", "2026-10-05", 100_000_00),
            entry("b", "2026-10-06", 250_000_00),
            entry("c", "2026-10-07", 90_000_00),
            entry("d", "2026-10-08", 105_000_00),
            entry("e", "2026-10-08", 120_000_50),
        ],
        [],
        {},
    )
    assert rules(found) == [("a", "round_sum"), ("b", "round_sum")]
    assert "Rs 100,000" in found[0]["issue"]


def test_a_regular_round_payment_is_not_flagged_again():
    salary = {"memo": "Salaries and Wages: SALARY TRANSFER STAFF"}
    found = find_anomalies(
        [
            {**entry("a", "2026-10-28", 650_000_00), **salary},
            {**entry("b", "2026-10-29", 650_000_00), "memo": "Advance to director"},
        ],
        [{**entry("old", "2026-09-28", 650_000_00), **salary}],
        {},
    )
    assert rules(found) == [("b", "round_sum")]


def test_sunday_postings():
    # 04/10/2026 is a Sunday; 05/10/2026 a Monday.
    found = find_anomalies([entry("a", "2026-10-04", 1_234_56), entry("b", "2026-10-05", 1_234_56)], [], {})
    assert rules(found) == [("a", "sunday")]


def test_first_entry_for_a_vendor_is_flagged_once():
    vendors = {"d1": "Gul Ahmed Fabrics (Pvt) Ltd", "d2": "GUL AHMED FABRICS (PVT.) LTD", "d0": "Lucky Cement"}
    found = find_anomalies(
        [
            entry("a", "2026-10-05", 50_123_00, "d1"),
            entry("b", "2026-10-20", 51_456_00, "d2"),
            entry("c", "2026-10-21", 9_999_00, "d0"),
        ],
        [entry("old", "2026-07-01", 9_999_00, "d0")],
        vendors,
    )
    assert rules(found) == [("a", "new_vendor")]
    assert "Gul Ahmed Fabrics (Pvt) Ltd" in found[0]["issue"]


def test_amount_far_above_the_vendors_usual():
    vendors = {f"h{i}": "K-Electric" for i in range(4)} | {"p": "K-Electric", "q": "K-Electric"}
    history = [
        entry(f"h{i}", f"2026-0{i + 6}-10", paisa, f"h{i}")
        for i, paisa in enumerate([40_100_00, 42_300_00, 39_800_00, 41_000_00])
    ]
    found = find_anomalies(
        [entry("p", "2026-10-10", 130_456_00, "p"), entry("q", "2026-10-12", 110_789_00, "q")], history, vendors
    )
    assert rules(found) == [("p", "unusual_amount")]
    assert "more than 3 times the usual Rs 40,550" in found[0]["issue"]


def test_too_little_history_to_judge_the_usual_amount():
    vendors = {"h0": "Shell", "h1": "Shell", "p": "Shell"}
    history = [entry("h0", "2026-08-01", 1_000_00, "h0"), entry("h1", "2026-09-01", 1_000_00, "h1")]
    assert find_anomalies([entry("p", "2026-10-01", 9_000_00, "p")], history, vendors) == []


def test_same_amount_to_the_same_vendor_within_a_week():
    vendors = {"d1": "Shell", "d2": "Shell", "d3": "Shell", "d0": "Shell"}
    found = find_anomalies(
        [
            entry("a", "2026-10-01", 12_345_00, "d1"),
            entry("b", "2026-10-06", 12_345_00, "d2"),
            entry("c", "2026-10-20", 12_345_00, "d3"),
        ],
        [entry("old", "2026-09-01", 5_000_00, "d0")],
        vendors,
    )
    assert rules(found) == [("b", "repeat_payment")]
    assert "01/10/2026" in found[0]["issue"]


def test_reversals_and_reversed_entries_are_left_out():
    found = find_anomalies(
        [
            entry("a", "2026-10-04", 200_000_00, status="reversed"),
            entry("b", "2026-10-04", 200_000_00, reversal_of="a"),
        ],
        [],
        {},
    )
    assert found == []
