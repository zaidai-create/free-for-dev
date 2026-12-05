"""The instructions every AI provider gets, so Claude, Gemini and the others are asked the same thing."""

import json

SYSTEM = (
    "You work for a Chartered Accountant's firm in Pakistan, preparing records that a "
    "qualified accountant will review before anything is posted. Report only what the "
    "document or the facts you are given actually contain. Never guess a figure: leave a "
    "field empty and add a warning instead. Amounts are in Pakistani rupees unless the "
    "document says otherwise. Dates on Pakistani documents are day first."
)


def extract_document(client_name: str) -> str:
    return (
        f"Our client is {client_name!r}. Read this document and fill the schema. "
        "doc_type 'invoice' means our client issued it to a customer "
        "(issued_by_client true); 'bill' means a supplier billed our client. "
        "Copy amounts exactly as printed. Give a confidence for every field."
    )


EXTRACT_STATEMENT = (
    "This is a bank statement. List every transaction line in order. "
    "Money in is positive, money out negative. Include the running balance "
    "and the opening and closing balances when printed."
)


def choose_account(facts: dict, chart: list[dict]) -> str:
    return (
        "Choose the one posting account from this client's chart of accounts "
        "that the main amount of this document belongs to. Use only a code "
        "from the chart. Explain your reasoning in one or two sentences.\n\n"
        f"Chart: {json.dumps(chart)}\n\nDocument: {json.dumps(facts, default=str)}"
    )


def classify_question(question: str) -> str:
    return f"Classify this management question: {question!r}"


def narrative(purpose: str, facts: dict) -> str:
    return (
        f"Task: {purpose}\nWrite at most 5 short sentences in plain English for "
        "a Pakistani business owner. Use ONLY figures that appear in the facts "
        "below, copied exactly as written there. Do not calculate new numbers. "
        f"\n\nFacts: {json.dumps(facts, default=str)}"
    )


def reminder(facts: dict) -> str:
    return (
        "Draft a short, polite payment reminder from our client to its customer. "
        "A person will review it and send it; do not promise anything or threaten. "
        f"Use only these facts: {json.dumps(facts, default=str)}"
    )
