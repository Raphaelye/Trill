# PRD: Trill

**Product name:** Trill **Author:** CleverRaph **Status:** Draft v1.0 **Date:** 16 November 2026 **Next milestone:** UI design

---

## 1. Overview

Trill is a web app that turns a TradingView chart screenshot (a Long or Short position drawn with the TradingView position tool) into live trades across the user's own MetaTrader accounts. The user picks Long or Short, uploads or pastes the image, reviews and edits the parsed Entry, Stop Loss (SL) and Take Profit (TP), selects which connected accounts should trade, confirms, and the system executes on each selected account using that account's own risk settings.

## 2. Problem

Traders who analyse on TradingView and hold several broker or prop-firm accounts must re-enter the same trade by hand on each account, calculating lot size separately for each. This is slow, error-prone, and causes missed entries. There is no simple tool that goes from "the chart I drew" to "orders placed on my accounts" with per-account risk applied.

## 3. Goals and non-goals

### Goals

- Go from a chart image to orders on multiple accounts in under 60 seconds.
- Keep the user in control: direction is chosen by the user, numbers are editable, accounts are selectable, and a final confirmation is required.
- Apply each account's risk rules automatically and explain clearly when an account cannot trade and why.
- Keep broker credentials out of our systems wherever possible.

### Non-goals (MVP)

- Fully automatic execution without confirmation.
- Copy trading or managing other people's money.
- Telegram or other signal-channel ingestion.
- Trailing stops, partial take profits, break-even automation.
- Backtesting or signal-quality analytics.
- Platforms other than MT4/MT5 through MetaApi.

## 4. Target users

**Primary:** Self-directed retail traders who chart on TradingView and trade on one or more MT4/MT5 accounts (personal, funded/prop-firm, demo).

**User need:** "I drew the setup once. I want it placed on my accounts correctly, sized to each account's risk, without retyping."

Each user signs up, connects and manages only their own accounts.

## 5. Core user flow

1. Sign up or log in.
2. Connect one or more MT4/MT5 accounts (via MetaApi).
3. Configure risk settings per account.
4. Open the New Signal screen and choose the **Long** or **Short** tab.
5. Upload or paste the chart image.
6. System parses the image and returns symbol, Entry, SL and TP.
7. System validates the numbers against the chosen direction.
8. User reviews the Confirmation screen: edits numbers if needed, sees R:R and per-account previews, and ticks the accounts to trade.
9. User clicks **Execute**, then confirms in the summary dialog.
10. System places orders per account and shows live per-account results.
11. Signal and results are saved to history.

## 6. Features

### 6.1 Authentication and user management (MVP)

- Passwordless sign-up and log-in (decided 26 November 2026): a 6-digit code sent by email, or Google sign-in. Codes rather than magic links, so the user stays on the page they started on.
- The emailed code also verifies the email address at sign-up. No passwords are stored, so there is no password reset.
- Provided by Clerk, with Trill's own sign-up and log-in screens.
- Session management and logout from all devices.
- Optional two-factor authentication (strongly recommended before launch because the product can place trades).

### 6.2 Trading account management (MVP)

- Add an account: label, MT platform (MT4/MT5), login, broker server, password.
- Password is sent to MetaApi's provisioning API; we store only the MetaApi account ID and non-secret metadata.
- Account list shows label, broker, platform, balance, equity, currency, and connection status (Online, Connecting, Idle, Offline, Auth failed). Idle means the account was stopped on MetaApi to save cost (Section 16) and starts again with its plan's hours or when the user begins a signal; it is not an error.
- Edit label, risk settings and symbol mapping.
- Reconnect an account with a new master password after it was changed at the broker. The password goes to MetaApi only, and the account restarts with it; its risk settings, symbol map and history stay. It waits while an order is on its way to that account.
- Enable or disable an account (disabled accounts are never offered for execution).
- Delete account (removes it from MetaApi and our records; history is retained but anonymised to the account label).
- Onboarding copy must state that the **master (trading) password** is required, not the investor password, and explain why.

### 6.3 Per-account risk settings (MVP)

| Setting | Description | Suggested default |
| --- | --- | --- |
| Risk per trade (%) | Percent of balance risked if SL is hit | 1% |
| Max daily loss (% or amount) | Block new trades once reached | 3% |
| Max open trades | Total open positions allowed | 5 |
| Allowed symbols | Whitelist; empty means all | Empty |
| Minimum R:R | Reject setups below this ratio | 1.0 |
| Max lot size cap | Hard ceiling regardless of calculation | None |
| Price drift tolerance | Max distance between current price and Entry for market execution | User-set, per symbol class |
| Symbol map | Our symbol to this broker's symbol | Auto-suggested |
| Enabled | Master on/off | On |

Defaults above are suggestions to validate with users, not requirements.

### 6.4 Signal input (MVP)

- **Long and Short tabs.** Direction is set by the tab and is never inferred from the image.
- **Upload:** drag and drop or file picker (PNG, JPG, WebP; size limit, e.g. 10 MB).
- **Paste:** clipboard image via paste event (Ctrl/Cmd+V), with a visible "Paste image" hint.
- Image preview with replace and remove actions.
- Image is stored securely and linked to the signal record.

### 6.5 Image parsing (MVP)

- A vision model reads the image and returns strict JSON: symbol, entry, stop\_loss, take\_profit, plus a per-field confidence and any visible timeframe/notes.
- The direction from the tab is passed in as context so the model focuses on reading digits.
- The original model output is stored unchanged as `raw_parse`.
- Retry once on malformed output; on second failure fall back to manual entry (see Section 9).

### 6.6 Validation (MVP)

Run on parse and again on every edit:

- **Long:** SL < Entry < TP. **Short:** TP < Entry < SL.
- All three values are positive numbers with sensible decimal precision for the symbol.
- Symbol is recognised and mappable on at least one connected account.
- Prices fall within a plausible range for the symbol (compared with the current quote).
- R:R is computed and shown; unusual values (very high or very low) show a warning, not a block.
- Wrong-tab detection: if the numbers fit the opposite direction, show "These numbers look like a Short. Switch tab?" with a one-click switch.

### 6.7 Confirmation screen (MVP)

One screen containing:

1. **Parsed values (editable):** symbol, entry, SL, TP, with the original image beside them. Edited fields are visibly marked.
2. **Derived values:** distance to SL and TP in points/pips, R:R, order type that will be used.
3. **Account checklist:** each connected account as a row with a checkbox, status, calculated lot size, risk amount, and either "Ready" or a disabled state with the skip reason (Section 8).
4. **Select all eligible / Clear** controls. No account is pre-selected; the user ticks the accounts to execute on.
5. **Totals:** number of selected accounts and total risk across them.
6. **Execute button:** labelled with the live count, e.g. "Execute on 3 accounts". Disabled when zero accounts are selected or any required value is invalid.

### 6.8 Final confirmation check (MVP)

Clicking Execute opens a compact dialog showing the four things most likely to be wrong: **direction, symbol, number of accounts, total risk**, plus Entry/SL/TP. Buttons: **Cancel** and **Confirm**. Confirming generates the idempotency key and locks the Execute button until results return.

### 6.9 Execution (MVP)

- One signal fans out to one job per selected account through a queue.
- Each job independently recalculates lot size and re-checks eligibility server-side at run time.
- **Order type** is chosen from Entry relative to the current price:
  - Close to the current price (within drift tolerance): the user chooses Market or Limit on the confirmation screen.
  - Long with Entry below current ask: buy limit. Long with Entry above: buy stop.
  - Short with Entry above current bid: sell limit. Short with Entry below: sell stop.
- SL and TP are attached to the order at placement.
- Each execution is recorded with status, broker order ID, fill price, and any error.
- Live per-account status in the UI: Queued, Placing, Placed (pending), Filled, Skipped (reason), Failed (reason).

### 6.10 Results and history (MVP)

- Per-account result table with retry for retryable failures.
- History page listing signals with image thumbnail, symbol, direction, values, accounts used, and outcome per account.
- Signal detail page showing original image, raw parse versus final values (so edits are visible), and the execution log.
- Trade analytics (Premium only; reworked 17 December 2026 into a trading journal; designed, not built). It covers closed trades that Trill placed, and shows:
  - Total R, with a running total trade by trade, trades won, average win, loss and trade, and the biggest drop from a high.
  - Risk per trade: the average, the largest and what is at risk now, for each account against its setting.
  - Planned R:R against actual, and whether the take profit, the stop loss or the trader closed each trade.
  - Results by symbol, direction, day and account.
  - Every closed trade, with its levels, its result on each account and the trader's own note.

  R is a trade's result after commission and swap, divided by the money risked on it. A trade taken on several accounts counts once, at their average. Demo accounts are never added to live ones. Results come from the broker's deal history through MetaApi, matched to Trill's order by position ID (checked on a real MT5 demo account, 17 December 2026); Trill has to start saving them, and the account balance when each order is placed. It doesn't rate signals before they are traded (Section 3, Non-goals). Execution history itself is on every plan.

### 6.11 Safety controls (MVP)

- **Pause all execution** kill switch (global) and per-account disable.
- Audit log of confirmations, edits, and setting changes.
- Rate limit on signal submissions to avoid accidental floods.

### 6.12 Post-MVP backlog

- Account groups and select-by-group.
- Telegram bot or forwarded-image ingestion.
- Optional auto-execute mode for trusted sources.
- Partial TP, break-even, trailing stop.
- TradingView webhook ingestion as an alternative to images.
- Trade-closing and position monitoring from the app.
- Mobile app (React Native) and push notifications for fills and failures.
- Parser accuracy dashboard (based on how often users edit parsed values).

## 7. Risk engine

### 7.1 Position size

```
risk_amount = account_balance * risk_pct
sl_distance = |entry - stop_loss|
lot = risk_amount / (sl_distance / tick_size * tick_value)
```

Then:

1. Round down to the broker's lot step.
2. Apply the account's max lot cap and the broker's max volume.
3. If the result is below the broker's minimum lot, the account is **skipped** (never silently rounded up, which would exceed the user's risk).
4. Convert tick value to account currency using broker-provided data.
5. Check required margin against free margin before placing.

Symbol specification (contract size, tick size, tick value, min/max/step) is read per account from MetaApi, never hard-coded.

### 7.2 Daily loss check

Daily loss is realised plus floating loss since the account's day boundary, as a percent of starting-day balance. If the potential loss of the new trade (if SL hits) would push the account past the limit, the account is skipped.

## 8. Account eligibility and skip reasons

Every account is evaluated twice: at preview (so the user sees reasons before clicking) and again at execution time (because conditions change). Each reason has a code, a user-facing message, and a suggested action.

| Code | When it triggers | Message shown to user | Suggested action |
| --- | --- | --- | --- |
| ACCOUNT\_DISABLED | User turned the account off | "Account is disabled." | Enable in settings |
| ACCOUNT\_OFFLINE | Not connected or not synchronised | "Account is offline or still connecting." | Wait and retry; check broker status |
| AUTH\_FAILED | Broker rejected credentials (e.g. password changed) | "Broker login failed. Reconnect this account." | Reconnect with the new password |
| INVESTOR\_PASSWORD | Account is read-only | "This account is connected with an investor (read-only) password." | Reconnect using the master password |
| TRADING\_NOT\_ALLOWED | Trading disabled by broker/account for this account | "Trading is disabled on this account." | Contact broker |
| SYMBOL\_NOT\_FOUND | No mapped symbol at this broker | "Symbol XAUUSD not found on this broker." | Set symbol mapping |
| SYMBOL\_NOT\_ALLOWED | Symbol not in the account whitelist | "Symbol not in this account's allowed list." | Edit allowed symbols |
| MARKET\_CLOSED | Symbol not tradable now | "Market is closed for this symbol." | Retry when open, or use a pending order if enabled |
| DAILY\_LOSS\_LIMIT | Limit reached or would be breached | "Daily loss limit reached." | Wait until reset or adjust limit |
| MAX\_OPEN\_TRADES | Open positions at cap | "Maximum open trades reached (5/5)." | Close a trade or raise the cap |
| RR\_BELOW\_MIN | R:R under the account minimum | "R:R 0.8 is below this account's minimum (1.0)." | Adjust levels or setting |
| LOT\_BELOW\_MIN | Calculated lot under broker minimum | "Risk too small for minimum lot size (0.01)." | Increase risk % or balance |
| LOT\_ABOVE\_MAX | Calculated lot over cap | "Lot size capped at X." (cap applied, shown as a warning, not a skip, unless cap makes risk invalid) | Review cap |
| INSUFFICIENT\_MARGIN | Free margin too low | "Not enough free margin." | Reduce risk or close positions |
| SL\_TOO\_CLOSE | SL or TP within broker's minimum stop distance | "Stop distance is below the broker's minimum." | Widen SL/TP |
| PRICE\_DRIFTED | Current price too far from Entry for the chosen order type | "Price has moved X points from entry." | Refresh price, edit entry, or use pending order |
| SUBSCRIPTION\_LIMIT | Plan's connected-account limit exceeded | "Account exceeds your plan limit." | Upgrade or remove an account |
| DUPLICATE\_SIGNAL | Same idempotency key already processed | "This signal was already executed." | Check history |

**Presentation rules**

- Skipped accounts stay visible in the checklist, disabled, with the reason inline. They are never hidden.
- At execution time, skipped accounts do not fail the batch. The rest proceed and the results table shows each skip with its reason.
- If **all** selected accounts are skipped, show a summary banner: "No orders were placed" plus the reasons grouped.

## 9. Error handling and fallbacks

### 9.1 Image and parsing errors

| Situation | Behaviour |
| --- | --- |
| Unsupported file type or too large | Reject with a clear message and accepted formats/size. |
| Clipboard has no image | Toast: "No image found in clipboard. Copy an image and try again." |
| Image is not a chart or no position tool found | "We couldn't find a position box in this image." Offer manual entry. |
| One or more values unreadable | Prefill what was read, leave unreadable fields empty and highlighted for manual input. |
| Model returns malformed or non-JSON output | Retry once automatically; on second failure, switch to manual entry with the image displayed. |
| Parser service timeout or outage | Show "Auto-reading is unavailable. Enter values manually." Manual entry always works so the user is never blocked. |
| Values fail direction check | Show the wrong-tab hint and keep fields editable. Execute stays disabled until valid. |
| Symbol unreadable or unknown | Symbol field left empty with a searchable dropdown of symbols from connected accounts. |
| Low-confidence digits | Highlight those fields and show a "Please verify" marker. |

### 9.2 Pre-execution errors

| Situation | Behaviour |
| --- | --- |
| No accounts connected | Empty state with a "Connect account" call to action; Execute hidden. |
| No eligible accounts | Show all accounts with reasons; Execute disabled. |
| Quote unavailable for symbol | Block market execution, offer pending order or retry. |
| Session expired mid-flow | Preserve the form state locally, prompt re-login, restore after. |

### 9.3 Execution errors (per account)

| Situation | Behaviour |
| --- | --- |
| Requote, off-quotes, price changed | Retry up to a small limit (e.g. 2) with fresh price; if still failing, mark Failed with reason and offer manual retry. |
| Trade context busy / server busy | Automatic retry with short backoff. |
| Invalid stops or invalid volume from broker | No automatic retry; mark Failed with the broker message in plain language. |
| Order rejected by broker (generic) | Mark Failed, show broker's message, offer retry only if retryable. |
| **Timeout or unknown outcome** | **Never blindly retry.** Query the account for an order or position tagged with this execution's client ID. If found, record it; if not found, mark "Unconfirmed, verify on broker" and allow a safe retry. This prevents duplicate positions. |
| MetaApi outage or rate limit | Queue retries with backoff; show "Delayed" status; notify the user if the delay exceeds a threshold (e.g. 60 seconds). |
| Partial batch success | Show per-account outcomes; only failed or retryable rows get a Retry button. |
| Double-click or repeated Execute | Rejected by idempotency key; UI also locks after first click. |
| Account disconnects mid-batch | That account marked Failed (ACCOUNT\_OFFLINE); other accounts unaffected. |

### 9.4 General principles

- Never fail the whole batch because one account fails.
- Always tell the user what happened per account, in plain language, with a next step.
- Never silently change a trade parameter (e.g. rounding lot up, altering SL/TP). Changes that reduce risk must be shown; changes that increase risk are not allowed.
- Log the technical error for support but show the user a readable message.

## 10. Data model (core)

| Table | Key fields |
| --- | --- |
| users | id, email, auth provider, plan, 2FA flag, created\_at |
| trading\_accounts | id, user\_id, metaapi\_account\_id, label, broker, platform, risk\_pct, max\_daily\_loss, max\_open\_trades, allowed\_symbols, min\_rr, max\_lot, drift\_tolerance, symbol\_map, enabled, status |
| signals | id, user\_id, direction, symbol, entry, sl, tp, image\_url, raw\_parse, was\_edited, idempotency\_key, status, created\_at |
| signal\_accounts | signal\_id, account\_id (selected accounts) |
| executions | id, signal\_id, account\_id, order\_type, lot\_size, risk\_amount, status, skip\_or\_error\_code, message, broker\_order\_id, fill\_price, client\_id, timestamps |
| audit\_log | id, user\_id, action, entity, before, after, ip, timestamp |

## 11. Architecture and technology

- **Frontend:** Next.js (React), with clipboard paste support and live status updates (WebSocket or server-sent events).
- **Backend:** Node (NestJS) using the MetaApi JavaScript SDK, or Python (FastAPI) if preferred for parsing tasks.
- **Queue:** Redis with BullMQ for per-account jobs, retries, and idempotency.
- **Database:** PostgreSQL.
- **Storage:** S3-compatible bucket for images with private access via signed URLs.
- **Parsing:** OpenAI vision model call with a strict JSON schema.
- **Broker connectivity:** MetaApi (cloud MT4/MT5).
- **Secrets and config:** managed secrets store; no broker passwords stored by us, or written to any log (Next.js prints server action arguments in development, so that is switched off).
- **Observability:** structured logs, error tracking, per-execution tracing.

## 12. Security and privacy

- Broker passwords go directly to MetaApi's provisioning; we persist only account IDs.
- All data encrypted in transit and at rest; images accessed through short-lived signed URLs.
- Server-side authorisation on every account and signal; a user can never reference another user's account ID.
- Server recalculates all trade values; the client is never trusted for lot size.
- Audit log for confirmations, edits, and settings changes.
- Rate limiting and abuse protection on upload and execute endpoints.
- Clear data retention and deletion policy; account deletion removes the MetaApi link.

## 13. Legal and compliance (to validate with a professional)

- Product is an execution tool for the user's own accounts. It does not give signals, advice, or manage third-party funds.
- Terms of service and a clear disclaimer: not financial advice; the user is responsible for trades they confirm.
- Risk warning on onboarding and near the Execute action.
- Check requirements in target jurisdictions and MetaApi/broker terms before charging users. This section is not legal advice.

## 14. Non-functional requirements

| Area | Target (to validate) |
| --- | --- |
| Parse time | Under 10 seconds typical |
| Upload to confirmation screen | Under 15 seconds typical |
| Execute to first order placed | Under 5 seconds per account typical, accounts processed in parallel |
| Availability | High availability for execution path; manual-entry fallback if parser is down |
| Responsiveness | Fully usable on desktop and mobile browsers |
| Accessibility | Keyboard navigable, sufficient contrast, clear error text |

## 15. Success metrics

- Time from image to execution (median).
- Parser correction rate: percent of signals where the user edited any parsed value (accuracy proxy from `raw_parse` versus final).
- Execution success rate per account.
- Skip-reason distribution (reveals confusing settings or missing symbol maps).
- Duplicate-order incidents (target: zero).
- Activation: percent of new users who connect an account and execute a first demo signal.

## 16. Cost considerations (verify current pricing)

- **MetaApi:** per connected account per month; likely the largest recurring cost, so plan pricing per connected account.
- **Vision LLM:** small cost per image.
- **Hosting, database, queue, storage:** modest at MVP scale.
- Idle connected accounts still cost money, so consider a policy for unused accounts.
- **MetaApi rates (billing page, 3 December 2026; cloud-g2, High reliability, the only option on cloud-g2):** $0.0127575 an hour while an account is deployed, plus $0.076545 each time it is deployed. They also charge $0.001063125 an hour while an account is added but not deployed, and $2.12625 once for each new account added; adding the same account again later is charged at most once a month. An account deployed all month costs about $9.39. MetaApi support confirmed the deployment charge comes on top of the hours, and quoted prices 1–6% lower, excluding VAT; the cost model keeps the billing page's figures.
- **Failed adds:** $0.105 each when an add is tried again after a permanent error, such as a wrong password or an unknown server. Trill never retries those automatically; it stops the account and asks the trader to re-enter their login.
- **API usage:** the MetaApi API itself is free. Its requests use rate-limit credits, not money (5,000 credits per account every 10 seconds; one signal uses about 170 per account). CopyFactory, MetaStats and the risk-management API cost extra and aren't used.
- **When accounts run (decided 16 December 2026, replacing the policy of 26 November):** starting an account on MetaApi took from 77 seconds to 10 minutes when measured, and one start never finished, so a trader who waits for a start can miss the price. A start also costs as much as 6 hours of running.
  - **Pro:** accounts run while markets are open, from an hour before they open on Sunday (17:00 New York time) until they close on Friday (17:00). They stop after 3 trading days in which the trader didn't use Trill, and start again when the trader comes back.
  - **Premium:** accounts run all the time, weekends included.
  - **Free trial:** the same hours as Pro. When the trial ends, its account is stopped and isn't started again until the user is on a paid plan. After 14 days without one, Trill removes it from MetaApi and from the user's accounts; signal history stays. A trial account that never connects is removed the same way 14 days after it was added, since its trial never starts.
  - **Every plan:** beginning a signal starts any account that isn't running (a weekend crypto trade, say) and keeps it up for 6 hours. An account is never stopped while one of its orders is on its way. The server looks after accounts every 5 minutes whether or not anyone has Trill open, and retries a start that hung up to 2 more times.
- **Pricing check:** `npm run check:pricing` in `web/` costs one heavy customer per plan (22 trading days, signals at the plan limit, one account) and fails if a paid plan's margin drops below 30% or a free trial costs more than $5 in all. It uses the MetaApi rates above and $0.01 per screenshot read (measured 1 December 2026 at $0.003–0.005, doubled for retries). On 16 December 2026 every plan passed: free trial $4.07 once, including the $2.13 MetaApi charges for a new account ($2.13 more for each other account the trial connects, up to 2), Pro 50% (43% yearly), Premium 70% (67% yearly).

## 17. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Misread digits cause a bad trade | User-chosen direction, editable fields, image side by side, derived R:R and risk shown, final confirmation dialog |
| Duplicate orders on retry or double click | Idempotency key, UI lock, client-ID reconciliation after timeouts |
| Symbol mismatch across brokers | Per-account symbol map with auto-suggestion; skip with clear reason if unmapped |
| User connects live account too early | Demo-first onboarding prompt, risk warning, small default risk |
| Credential trust concerns | Passwords go to MetaApi only; transparent security page |
| MetaApi dependency or cost growth | Abstract broker layer so other connectors (cTrader, crypto) can be added |
| Regulatory change or classification | Legal review before commercial launch |

## 18. Milestones (suggested)

1. **UI design:** screens and components (next step).
2. **Foundations:** auth, database, account connection through MetaApi (demo accounts).
3. **Parsing and confirmation:** upload and paste, parse, validate, edit, Long/Short tabs.
4. **Risk engine and eligibility:** lot sizing, skip reasons, preview.
5. **Execution:** queue, per-account results, retries, idempotency.
6. **History, safety controls, hardening:** audit log, kill switch, error catalogue polish.
7. **Private beta on demo accounts**, then limited live beta.

## 19. UI scope for the next step

Screens to design first:

1. Sign up / log in
2. Dashboard (accounts overview, recent signals)
3. Connect account flow (with master-password explainer)
4. Account settings (risk rules, symbol map)
5. **New Signal** (Long/Short tabs, upload and paste zone)
6. **Confirmation screen** (editable values, image, account checklist, totals, Execute)
7. Final confirmation dialog
8. Execution results (per-account status, skip and error states, retry)
9. History and signal detail
10. Global states: empty, loading, offline, error, kill-switch active

## 20. Decided by team

1. Decided: users cannot override risk % per signal on the confirmation screen. Risk is set per account when the account is added and set up.&#32;
2. Default selection: decided, no account is pre-selected; the user selects the accounts to execute on.
3. Pending orders (limit/stop) in MVP: decided. Far from the current price, a limit order is used; close to it, the user picks Market or Limit.
4. Remember last account selection between signals? Decided: no.
5. Pricing model: decided, tiered and priced per connected account (updated 16 December 2026). Free trial, which replaced the Free plan: 7 days, 1 account, 20 signals in total, no card. The 7 days start when the first account connects. One trial per person and per broker account: Trill keeps a one-way code of each account's server and login, so an account used before can't get another trial. A trial can connect up to 3 different accounts, one at a time. When it ends, new signals and account connections are off and the account is disconnected; orders already at the broker stay there. Pro: $19 per account a month, up to 10 accounts, up to 20 signals per week, accounts connected while markets are open (16 December 2026). Premium: $49 per account a month, unlimited accounts, 10 signals a day (fair use), accounts connected at weekends too, and trade analytics (17 December 2026; Section 6.10). Yearly billing charges 10 months for 12. MetaApi's real rates replaced the placeholder on 3 December 2026 and every plan still clears its margin (Section 16). An ended trial's account is kept for 14 days, in case the user chooses a plan, then removed. Still to do: taking payment. No provider is chosen: the business is registered in Nigeria and sells worldwide, and Paddle, Polar and Creem prohibit trading software (checked 16 December 2026).
6. Decided: Product name: Trill. \
Typogrphy: IBM Plex Sans \
Color: Silver for Background, darker silver gradient to create polished interface. \
Accent: Muted cyan.&#32;

7. Decided: direction is worded **Long / Short** everywhere (landing page, New Signal tabs, code). Broker order types keep MetaTrader's names (buy limit, sell stop, and so on).
8. Decided: Terms of Service and Privacy Policy are separate pages (`/terms`, `/privacy`), published as drafts until legal review (Section 13).
9. Decided (4 December 2026): risk settings are open and flexible; the trader decides. Trill refuses only values that can't work (no risk at all, more than the whole balance, part of a trade) and shows a recommended range beside each setting. Outside it, Trill warns and says what the value means in money, but still saves it. Recommended: risk per trade 2% or less, max daily loss 5% of the balance or less, 10 or fewer open trades, minimum R:R of 1 or more.
