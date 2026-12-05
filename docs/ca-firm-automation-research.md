# What else a Pakistani CA firm does, and what Financey can automate

Researched 05/12/2026 for Financey. Tax rates are from the Finance Act 2025 summaries by KPMG
Taseer Hadi & Co. and RACO (links at the end). Deadlines and rates change every budget: a CA
checks them before they are used for a client, and the app keeps them in one rules file
(`apps/web/src/lib/pk-tax.ts`) so a change is made once.

## 1. Who can now file with Financey (tax year 2026)

| Taxpayer | What Financey works out | Rule |
| --- | --- | --- |
| Salaried person | Salaried slabs when salary is more than 75% of taxable income | Finance Act 2025, Division I |
| Shopkeeper, trader, professional, freelancer at home | Business slabs (15% to 45%) | Division I, non-salaried |
| Landlord | Rent after s.15A deductions, at the person's normal rates | s.15, s.15A |
| Pensioner | 0% up to Rs 10M from a former employer, 5% above | Finance Act 2025 |
| Saver and investor | Bank profit 20%, other profit on debt 15%, dividends 15% / 25% / 7.5% | s.7B, s.5, s.150, s.151 |
| Share trader | Capital gain by purchase date and holding period | s.37A |
| Plot, house or flat seller | Capital gain by asset type, purchase date and holding period | s.37(1A) |
| IT and services exporter | 0.25% (PSEB IT) or 1% (other services), final | s.154A |
| Person with foreign income | Foreign tax credit, the lower of tax paid abroad and Pakistan tax | s.103 |
| Firm or AOP | Business slabs, professional firms capped at 40%, surcharge 10% | Division I, s.4AB |
| Company | 29%, small company 20%, banking 39%, super tax 1% to 10% above Rs 150M | Division II, s.4C |
| Large business | Minimum tax on turnover (1.25%, 0.75%, 0.5%, 0.25%); individuals and AOPs from Rs 100M turnover | s.113 |
| Everyone | Zakat as a deduction; donation (30%, companies 20%) and pension-fund (20%) credits at the average rate | s.60, s.61, s.63 |

Still sent to a CA, on purpose:

- **Alternative corporate tax (s.113C).** Not worked out, only flagged.
- **Fixed-tax regimes.** Builders and developers, and retailers under special schemes.
- **Other taxpayers.** Non-residents, NPOs and trusts, and insurance, oil and gas.
- **Agricultural income.** It is taxed by the provinces.
- **Anything without a rule here.** The app does not guess.

## 2. The rest of a CA firm's work

The table lists the recurring work of a small or mid-size Pakistani CA, accounting or tax firm. It
shows what Financey does today, and what could be automated.

| Work | How often | Financey today | Can be automated next |
| --- | --- | --- | --- |
| Bookkeeping from bills, invoices and receipts | Daily | Yes: reads, codes and drafts entries for approval | |
| Bank reconciliation | Monthly | Yes | |
| Receivables and payables, chasing clients | Weekly | Yes, reminders drafted | |
| Month-end close and reports | Monthly | Yes | |
| Cash forecast | Weekly | Yes, 13 weeks | |
| Income tax returns | Yearly | Yes, every taxpayer above | |
| Wealth statement and reconciliation | Yearly | Yes, individuals | Asset register carried from last year |
| **Sales tax return (goods)**, FBR | Monthly | No | Build the return from the books; match purchase invoices with the FBR annex (input tax) |
| **Sales tax on services**: SRB, PRA, KPRA, BRA, and FBR for Islamabad | Monthly | No | Same engine, one return per province |
| **FBR digital invoicing** (e-invoicing) | Every sale | No | Send each sales invoice through a licensed integrator and keep the FBR invoice number |
| **Withholding tax** at payment time (s.149, s.153, s.155 and others) | Every payment | No | Suggest the section and rate when a payment is approved; track the challan (CPR) |
| **Withholding statements** (s.165) | Periodic | No | Build the statement from the payments ledger |
| **Advance tax** (s.147) | Quarterly | No | Work out each instalment from last year's tax and this year's results |
| **Payroll**, salary tax (s.149) and employee certificates | Monthly | No | Payroll with the salaried slabs already in Financey; certificates every year |
| **EOBI and provincial social security** | Monthly | No | Contribution lists from payroll |
| **FBR notices** (s.114(4), 122, 176, 177 and others) | When they come | No | Read the notice, record the deadline, draft a reply with the papers to attach |
| **Compliance calendar** for every client | Always | Partly (month-end and returns on Today) | One calendar of every due date per client, with reminders |
| **Company secretarial (SECP)**: annual return, director and address changes | Yearly and on events | No | Checklist and forms filled from client data |
| **Financial statements** with notes | Yearly | Reports only | Statements and standard notes from the closed books |
| **Tax depreciation schedule** | Yearly | No | Fixed-asset register with initial and normal allowances |
| **Audit support** | Yearly | Yes: evidence lists | |
| **Registration**: NTN, sales tax, provinces | Once per client | No | Collect the papers and prepare the forms |
| **Firm's own work**: engagement letters, time, billing | Monthly | No | Fees per client, invoices to clients, WIP |

What always stays with a person:

- signing and submitting to FBR, SECP or a province (PIN, OTP, password)
- paying a challan
- an opinion, audit or legal advice
- any judgement the rules do not settle

Financey prepares and checks this work. A person decides and submits.

## 3. What to build next, in order

Each item serves many clients every month, and reuses what is already built.

1. **Compliance calendar** for all clients and all due dates (income tax, advance tax, sales tax,
   withholding statements, EOBI, SECP), shown on Today with WhatsApp reminders. Small effort, and
   every client feels it.
2. **Sales tax returns** (FBR and the provinces) from the books, with purchase-invoice matching.
   The biggest recurring job for business clients.
3. **Withholding tax at payment time** and the s.165 statement. Payments already go through
   approvals, so the section and rate can be suggested there.
4. **Payroll** with salary tax, EOBI and yearly certificates. The salaried slabs already exist.
5. **FBR notices**: upload, read, deadline, draft reply. Uses the document reader that already exists.
6. **Advance tax** each quarter, from the return engine.
7. **Financial statements and notes** from the closed books.
8. **FBR digital invoicing** through a licensed integrator. FBR has moved the deadlines several
   times and now allows several integrators, so connect to one rather than become one first.
9. **SECP filings** checklist.
10. **Practice management**: engagement letters, time and billing.

## 4. AI for the demo: free keys

The agents work with any of these. A partner adds the key in **Settings → AI for the agents**,
never in chat or code. The key is checked with the provider and kept in Supabase Vault.

| Provider | Where to get a key | Notes |
| --- | --- | --- |
| Google Gemini | aistudio.google.com/apikey | Free tier; reads PDFs and photos directly. Daily limits are small and change, so check them in AI Studio. |
| Groq | console.groq.com/keys | Free tier; fast; reads photos and text PDFs (not scanned PDFs). |
| OpenRouter | openrouter.ai/keys | Some free models; limits per day. |
| Anthropic Claude | console.anthropic.com | Paid; set as `ANTHROPIC_API_KEY` on the agent service. |

Use **demo data only** with a free key. Free tiers can use what is sent to improve the provider's
products; Google says so for the Gemini API's unpaid tier. For real client papers, use a paid key
under terms that keep data private.

Whatever the AI reads still goes through the rules and a person's approval before it reaches the
books, and every result says which AI or Sandbox produced it.

## Sources

- KPMG Taseer Hadi & Co., [A Brief on Finance Act 2025](https://assets.kpmg.com/content/dam/kpmgsites/pk/pdf/2025/07/A-Brief-on-Finance-Act-2025.pdf.coredownload.inline.pdf)
  (tax rate card, tax year 2026)
- RACO, [Finance Act 2025](https://www.racopk.com/FINANCE-ACT-2025.pdf)
- FBR, [File income tax return](https://www.fbr.gov.pk/categ/file-income-tax-return/51147/80860/)
  and [IRIS](https://iris.fbr.gov.pk)
- FBR digital invoicing:
  - [ProPakistani, 09/09/2025](https://propakistani.pk/2025/09/09/fbr-launches-digital-invoicing-system-for-sales-taxpayers/)
  - [Express Tribune](https://tribune.com.pk/story/2565947/fbr-rolls-out-digital-invoicing)
  - [Profit, 08/01/2026](https://profit.pakistantoday.com.pk/2026/01/08/fbr-to-penalise-companies-for-non-compliance-with-electronic-sales-tax-invoice-integration/)
  - [ProPakistani, 31/03/2026](https://propakistani.pk/2026/03/31/fbr-cracks-down-on-tax-errors-but-gives-businesses-72-hours-to-correct-invoices/)
  - [Profit, 01/04/2026](https://profit.pakistantoday.com.pk/2026/04/01/fbr-allows-multiple-integrators-for-e-invoicing-integration/)
  - [Sovos: deadlines postponed](https://sovos.com/regulatory-updates/vat/pakistan-mandatory-e-invoicing-integration-deadlines-postponed/)
- Free AI limits (these change; check the provider's console):
  - [Gemini API free tier](https://www.scriptbyai.com/gemini-api-free-tier-limits/)
  - [Groq free tier](https://www.grizzlypeaksoftware.com/articles/p/groq-api-free-tier-limits-in-2026-what-you-actually-get-uwysd6mb)
