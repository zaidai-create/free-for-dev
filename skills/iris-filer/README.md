# IRIS Filer (Claude skill)

Fills an approved, taxpayer-confirmed Financey return (an individual, a firm or a company) into FBR's IRIS in the CA's own Chrome, and stops
before Submit, the PIN/OTP and any payment.

## Install once

1. Download `iris-filer.zip` from Financey (any approved return → **Fill IRIS automatically** →
   **Get the IRIS Filer skill**), or take this folder from the repository.
2. In Claude (desktop app or claude.ai): **Settings → Capabilities → Skills → Upload skill**, and
   choose the zip. In Claude Code, copy the folder to `~/.claude/skills/iris-filer/`.
3. Connect **Claude in Chrome** (the browser extension) so Claude can work in your IRIS tab.

## Each return

1. In Financey, open the return once it shows **Ready to file** → **Download fill plan**.
2. In Claude, say "fill IRIS with this plan" and attach the `iris-plan-*.json` file.
3. Sign in to IRIS yourself when Claude opens it. Claude fills and checks the figures, then stops.
4. Check the draft, pay any tax (PSID), press **Submit** and enter your PIN yourself.
5. Back in Financey: **Mark as filed** with IRIS's reference.

See `SKILL.md` for the rules Claude follows and `references/` for the IRIS route and the papers list.
