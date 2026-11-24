# Financey user guide

For partners, reviewers and accountants at a CA firm. Read the "Daily work" section first; the
rest is reference.

Live app: https://financeywork.ample.run · Marketing site: https://financey.ample.run

## The idea in one paragraph

Clients send bills, receipts and bank statements. Financey's agents read them, write the journal
entries, match the bank and prepare reports and tax workpapers. **Nothing reaches the books until a
person approves it.** Your job moves from typing to checking.

## Who can do what

| Role | Who | Can |
|---|---|---|
| Partner | Firm admin | Everything, on every client. The only one who can reopen a closed month. |
| Reviewer | Assigned per client | Approve or reject the agents' work, and close the month, for their clients. |
| Accountant | Assigned per client | Upload, run agents, send a month for review. Cannot approve or close. |
| Client user | The client's own staff | Upload documents and see their own company only. |

Each client's data is walled off inside the database. A person not assigned to a client cannot see
it even by typing its address.

## Daily work

1. **Sign in.** You land on **Today**.
2. **Today** shows, across all your clients:
   - what is waiting for approval, riskiest first;
   - documents the agents could not read cleanly;
   - customers who are late paying, largest first;
   - bills due in the next 7 days;
   - tax deadlines in the next 30 days;
   - last month's close status for every client.

   Each card at the top opens the screen where you deal with it.
3. **Approve.** High-risk items (large amounts, possible duplicates, low confidence) are listed
   first; look at each one. Low-risk items can be approved together with **Approve N low-risk**,
   then **Yes, approve**. Rejecting always needs a reason, so the accountant knows what to fix.
4. **Upload** new documents on **Documents**. Pick the client and the kind of document.

## Month-end close

Each client's month moves through three steps:

```
Open  ──Send for review──▶  In review  ──Close month──▶  Closed
                              │                            │
                              └──Send back──▶ Open         └──Reopen (partner, with a reason)──▶ Open
```

- **Send for review**: any accountant or reviewer on the client.
- **Close month**: only the client's reviewer or a partner, and only when nothing is left open.
  Today lists what is stopping it:
  - journal entries still waiting for approval;
  - bank lines not matched or explained;
  - bank lines marked as exceptions;
  - bank matches waiting for approval.
- **Closed** months cannot take new entries. A partner can reopen one, but must write why; the
  reason goes into the audit log.

## Cash Forecast (Insights → Cash Forecast)

The next 13 weeks of cash for one client, with three lines:

- **Expected:** customers pay on the due date. Up to 30 days late, they pay in week 1; 31 to 90
  days late, in week 4; more than 90 days late is left out (shown separately).
- **Best case:** every customer pays, including the very late ones.
- **Worst case:** customers pay two weeks late and only four fifths of what they owe; regular
  costs are a tenth higher.

Bills are paid on their due date (overdue ones in week 1). Regular costs are the average monthly
salaries, rent and bank charges of the last three full months. Cash today is the balance of Cash in
Hand (1100) and Bank Accounts (1110).

Only approved entries count. If the expected line goes below zero you see a red warning; if only
the worst case does, an amber one.

## The other screens

| Screen | What it is for |
|---|---|
| Overview | Firm-wide figures: clients, revenue, collection rate, agent activity |
| Clients | Add a client, see who works on it, its months |
| Approvals | Every item waiting for a decision, and recent decisions with who decided |
| Agent Workforce | What each of the eight agents did and is doing; retry a failed run |
| Documents | Upload; see what the agent read, field by field, with confidence |
| Bookkeeping | Draft and posted journal entries |
| Bank Reconciliation | Bank lines and the matches proposed for them |
| Accounts Payable / Receivable | Open bills and invoices by age; reminder drafts |
| Financial Reports | P&L, balance sheet, cash flow for a month |
| CFO Intelligence | Ask a question in plain words; the answer lists its sources |
| Tax Preparation | Sales tax and withholding workpapers from CA-approved rates; deadlines |
| Audit Evidence | Which entries have their document and approval; what is missing |
| Activity Log | Every change, by whom and when. Nothing in it can be edited or deleted |

## What Financey never does

- Post an entry, pay anyone or file a return on its own.
- Use a tax rate a CA has not approved.
- Show one client's data to another client's people.
- Make up a figure: every number comes from a document or the books.

## Known limits today

- The agents run in **Sandbox mode** (fixed rules, no AI) until an Anthropic API key is added.
- The agent worker is not hosted yet, so a new upload on the live app waits in the queue.
- Reminders are drafted, not sent. There is no QuickBooks or Xero connection yet.
- A forgotten password is reset by a partner; there is no self-service reset.
