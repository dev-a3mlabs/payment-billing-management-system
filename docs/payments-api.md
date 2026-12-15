# Payment Limits and Transactions: Frontend Guide

An admin (or a super admin) gives each agent a **payment limit**. The agent can receive payments only up to what is **remaining**. The admin can **add** to or **reduce** the limit at any time. Everything is recorded like a bank statement: history can't be edited or deleted.

---

## 1. How the amounts work

Each agent has three amounts:

| Amount | Meaning |
|---|---|
| `totalAmount` | The limit of the current cycle |
| `usedAmount` | Received since the last **add** |
| `remainingAmount` | What the agent can still receive (`total - used`) |

| Event | Total | Used | Remaining |
|---|---|---|---|
| Admin **adds** ₹10,000 (first time) | 10,000 | 0 | 10,000 |
| Agent receives ₹7,000 | 10,000 | 7,000 | 3,000 |
| Admin **adds** ₹15,000 → new total = 3,000 left + 15,000 | 18,000 | 0 | 18,000 |
| Admin **reduces** ₹5,000 | 13,000 | 0 | 13,000 |
| Agent receives ₹4,000 | 13,000 | 4,000 | 9,000 |
| Agent tries ₹9,000.01 | ❌ rejected: more than remaining | | |
| Admin tries to reduce ₹10,000 | ❌ rejected: more than remaining | | |

- **Add:** total = remaining + amount, and used starts again from 0.
- **Reduce:** total and remaining go down by the amount. A reduce can't be more than the remaining amount.
- **Payment:** rejected when the amount is more than the remaining amount. An agent who never got a limit can't receive anything.
- All checks run **inside the database** with the agent's account locked, so two payments at the same moment can never pass the limit together.

---

## 2. Rules for every request

**Amounts**
- Send as a string or number: `"2500"`, `"2500.50"`, `2500.5`.
- Must be more than 0, at most 2 decimals, and at most `1000000000`.
- Every amount in a response is a **string with 2 decimals** (`"2500.50"`). Show it as is; don't convert it to a JavaScript number for calculations.

**`idempotencyKey`** (required on every POST)
- A new random value for each new action: `crypto.randomUUID()`, 16–64 letters, digits, `_` or `-`.
- Create it **when the form opens or when the user clicks submit**, and **reuse the same key when retrying** the same submit (network error, timeout, double click). A retried request is then **never applied twice**; it returns the first result.
- Same key with different details → `409 CONFLICT`.
- After a success, create a **new** key for the next action.

**Lists**
- Newest first. `limit` is 1–100 (default 20).
- The response has `nextCursor`. To load more, send it back as `?cursor=...`. `nextCursor: null` means there are no more rows.
- There's no total count or page numbers, so lists stay fast with millions of rows. Use "Load more" or infinite scroll.

**Times**
- Times are UTC ISO strings (`2026-12-14T05:12:31.152Z`). Show them in IST.

**Common errors**
- 401 `TOKEN_EXPIRED` / `INVALID_TOKEN`, 403 `MFA_SETUP_REQUIRED` / `PASSWORD_CHANGE_REQUIRED`: same handling as everywhere else.
- 400 `VALIDATION_ERROR`: show each `details[].message` under its `field`.

---

## 3. API list

| # | API | Who |
|---|---|---|
| 1 | `GET /api/v1/agent/payment-limit` | Agent |
| 2 | `GET /api/v1/agent/payment-limit/adjustments` | Agent |
| 3 | `POST /api/v1/agent/transactions` | Agent |
| 4 | `GET /api/v1/agent/transactions` | Agent |
| 5 | `GET /api/v1/{portal}/agents/:uuid/payment-limit` | Admin, super admin |
| 6 | `GET /api/v1/{portal}/agents/:uuid/payment-limit/adjustments` | Admin, super admin |
| 7 | `POST /api/v1/{portal}/agents/:uuid/payment-limit/adjustments` | Admin, super admin |
| 8 | `GET /api/v1/{portal}/transactions` | Admin, super admin |
| 9 | `POST /api/v1/public/transactions` | Anyone, no login (test only, see 4.5) |

Charts and reports are in [analytics-api.md](analytics-api.md).

`{portal}` is `admin` or `super-admin`. What each one can reach:
- **Admin:** their own agents.
- **Super admin:** agents of their own admins.
- **Main super admin:** every agent.

Any other agent returns **404 `Agent not found`**.

---

## 4. Agent APIs

### 4.1 My limit

`GET /api/v1/agent/payment-limit`

```bash
curl --location 'http://localhost:5000/api/v1/agent/payment-limit' \
--header 'Authorization: Bearer <ACCESS_TOKEN>'
```

**200 OK**
```json
{
  "success": true,
  "message": "Payment limit retrieved successfully",
  "data": {
    "totalAmount": "18000.00",
    "usedAmount": "5000.00",
    "remainingAmount": "13000.00",
    "updatedAt": "2026-12-14T09:30:00.000Z"
  }
}
```
If no limit was ever set, every amount is `"0.00"` and `updatedAt` is `null`.

### 4.2 My limit history (every add and reduce)

`GET /api/v1/agent/payment-limit/adjustments?limit=20&cursor=<nextCursor>`

```bash
curl --location 'http://localhost:5000/api/v1/agent/payment-limit/adjustments?limit=20' \
--header 'Authorization: Bearer <ACCESS_TOKEN>'
```

**200 OK**
```json
{
  "success": true,
  "message": "Payment limit history retrieved successfully",
  "data": {
    "items": [
      {
        "uuid": "9bb8b0be-9136-4543-88a9-7d54978ff6bd",
        "referenceNo": "LMT20261214QLBZXETU",
        "type": "add",
        "note": "Monthly top-up",
        "createdAt": "2026-12-14T08:35:00.000Z",
        "amount": "15000.00",
        "remainingBefore": "3000.00",
        "remainingAfter": "18000.00",
        "totalAfter": "18000.00",
        "createdBy": { "role": "super_admin", "username": null }
      },
      {
        "uuid": "2e3be58e-6997-40c9-bc0a-7f88d7ad4d07",
        "referenceNo": "LMT2026121459NG5N9H",
        "type": "add",
        "note": null,
        "createdAt": "2026-12-14T04:30:00.000Z",
        "amount": "10000.00",
        "remainingBefore": "0.00",
        "remainingAfter": "10000.00",
        "totalAfter": "10000.00",
        "createdBy": { "role": "admin", "username": "priya.admin" }
      }
    ],
    "nextCursor": null
  }
}
```

| Field | Meaning |
|---|---|
| `type` | `add` or `reduce` |
| `remainingBefore` → `remainingAfter` | What was left before and after this change |
| `totalAfter` | The total after this change |
| `createdBy.role` | `admin` or `super_admin` |
| `createdBy.username` | The admin's username. **`null` for a super admin**: show "Super admin" |

### 4.3 Receive a payment (dummy)

`POST /api/v1/agent/transactions`

| Field | Required | Rules |
|---|---|---|
| `amount` | Yes | See section 2 |
| `paymentMethod` | Yes | `cash`, `upi`, `card`, `net_banking`, `wallet`, `cheque`, `bank_transfer` |
| `idempotencyKey` | Yes | See section 2 |
| `note` | No | Up to 255 characters |

```bash
curl --location 'http://localhost:5000/api/v1/agent/transactions' \
--header 'Authorization: Bearer <ACCESS_TOKEN>' \
--header 'Content-Type: application/json' \
--data '{
  "amount": "4000",
  "paymentMethod": "upi",
  "idempotencyKey": "3f9c1d2e-8a7b-4c6d-9e0f-1a2b3c4d5e6f",
  "note": "Bill 1043"
}'
```

**201 Created**: saved as `success`, and the remaining amount is reduced.
```json
{
  "success": true,
  "message": "Payment recorded successfully",
  "data": {
    "transaction": {
      "uuid": "2322cfb9-390a-4f4e-bcfa-199deb840721",
      "referenceNo": "TXN20261214ZHD7BQH8",
      "currency": "INR",
      "paymentMethod": "upi",
      "status": "success",
      "note": "Bill 1043",
      "createdAt": "2026-12-14T10:15:00.000Z",
      "agent": { "uuid": "b35f010e-d406-4e48-bb40-82f2bbd87683", "username": "amit.agent" },
      "amount": "4000.00",
      "remainingBefore": "13000.00",
      "remainingAfter": "9000.00"
    },
    "balance": {
      "totalAmount": "13000.00",
      "usedAmount": "4000.00",
      "remainingAmount": "9000.00",
      "updatedAt": "2026-12-14T10:15:00.000Z"
    }
  }
}
```
Update the three amount cards from `data.balance`.

| Status | `error.code` | `message` | Show |
|---|---|---|---|
| 422 | `PAYMENT_LIMIT_EXCEEDED` | `Payment limit reached` | "This amount is more than your remaining limit (₹{remainingAmount}). Ask your admin to add more." Then reload 4.1 |
| 409 | `CONFLICT` | `This idempotency key was already used for a different request` | Create a new key and let the user submit again |
| 400 | `VALIDATION_ERROR` | `Validation failed` | Field errors |

### 4.4 My transactions

`GET /api/v1/agent/transactions?limit=20&cursor=&...filters`

Every filter is optional, and filters combine (AND). All dates and hours are **IST**.

**Paging**

| Query | Rules | Example |
|---|---|---|
| `limit` | 1–100, default 20 | `50` |
| `cursor` | `nextCursor` from the previous page | `NQ` |
| `sort` | `newest` (default) or `oldest` | `oldest` |

**Date**: use only **one** of `range`, `date`, or `from`/`to`. With none, every date is included.

| Query | Rules | Example |
|---|---|---|
| `range` | `today`, `yesterday`, `last_7_days`, `last_30_days`, `this_month`, `last_month` | `last_7_days` |
| `date` | One whole IST day | `2026-12-14` |
| `from`, `to` | A date (whole day, `to` included) or a date-time. Either one alone is fine. | `2026-12-01`, `2026-12-14` or `2026-12-01T09:00:00+05:30` |

**Payment**

| Query | Rules | Example |
|---|---|---|
| `status` | One or more of `success`, `failed`, `pending`, comma-separated | `failed,pending` |
| `paymentMethod` | One or more methods, comma-separated | `upi,card` |
| `minAmount`, `maxAmount` | Amounts, both included | `500`, `5000` |
| `referenceNo` | Exact reference | `TXN20261214ZHD7BQH8` |

**Peak hours**

| Query | Rules | Example |
|---|---|---|
| `hourFrom`, `hourTo` | IST hours 0–23, both included. `hourFrom` after `hourTo` wraps past midnight. | `18` and `21` = 6:00–9:59 pm. `22` and `2` = 10 pm–2:59 am |
| `dayOfWeek` | One or more of `sun`, `mon`, `tue`, `wed`, `thu`, `fri`, `sat` | `sat,sun` |

A list can also be sent as repeated keys: `?status=failed&status=pending`.

```bash
# Failed and pending UPI/card payments of the last 7 days, between 6 and 10 pm, oldest first
curl --location 'http://localhost:5000/api/v1/agent/transactions?range=last_7_days&status=failed,pending&paymentMethod=upi,card&hourFrom=18&hourTo=21&sort=oldest' \
--header 'Authorization: Bearer <ACCESS_TOKEN>'
```

| Validation message | When |
|---|---|
| `Use only one of: range, date, or from/to` | More than one date filter was sent |
| `From must be before to` | `from` is after `to` |
| `Min amount must not be more than max amount` | `minAmount` is greater than `maxAmount` |

**200 OK**
```json
{
  "success": true,
  "message": "Transactions retrieved successfully",
  "data": {
    "items": [
      {
        "uuid": "2322cfb9-390a-4f4e-bcfa-199deb840721",
        "referenceNo": "TXN20261214ZHD7BQH8",
        "currency": "INR",
        "paymentMethod": "upi",
        "status": "success",
        "note": "Bill 1043",
        "createdAt": "2026-12-14T10:15:00.000Z",
        "agent": { "uuid": "b35f010e-d406-4e48-bb40-82f2bbd87683", "username": "amit.agent" },
        "amount": "4000.00",
        "remainingBefore": "13000.00",
        "remainingAfter": "9000.00"
      }
    ],
    "nextCursor": "NQ"
  }
}
```

### 4.5 Test payment API (no login, test only)

`POST /api/v1/public/transactions`

This lets anyone record a payment for an agent, so you can fill the `transactions` table and the charts with data. It's **off by default**. Turn it on locally with this line in `.env`, then restart the server:
```
DUMMY_PAYMENT_API_ENABLED="true"
```
When it's off, the route doesn't exist (404). **Never turn it on in production.**

| Field | Required | Rules |
|---|---|---|
| `agentUuid` | Yes | An active agent |
| `amount` | Yes | See section 2 |
| `paymentMethod` | Yes | `cash`, `upi`, `card`, `net_banking`, `wallet`, `cheque`, `bank_transfer` |
| `status` | No | `success` (default), `failed` or `pending`. Only `success` uses the limit. |
| `note` | No | Up to 255 characters |
| `idempotencyKey` | No | See section 2. One is made up when it's missing. |

```bash
curl --location 'http://localhost:5000/api/v1/public/transactions' \
--header 'Content-Type: application/json' \
--data '{
  "agentUuid": "b35f010e-d406-4e48-bb40-82f2bbd87683",
  "amount": "1250.50",
  "paymentMethod": "card",
  "status": "success"
}'
```

**201 Created**: the same `data` as 4.3.

| Status | `error.code` | `message` |
|---|---|---|
| 400 | `BAD_REQUEST` | `Payment could not be processed` (not an active agent) |
| 422 | `PAYMENT_LIMIT_EXCEEDED` | `Payment limit reached` |
| 409 | `CONFLICT` | `This idempotency key was already used for a different request` |
| 400 | `VALIDATION_ERROR` | `Validation failed` |

---

## 5. Admin and super admin APIs

### 5.1 An agent's limit

`GET /api/v1/{portal}/agents/:uuid/payment-limit`

```bash
curl --location 'http://localhost:5000/api/v1/admin/agents/b35f010e-d406-4e48-bb40-82f2bbd87683/payment-limit' \
--header 'Authorization: Bearer <ACCESS_TOKEN>'
```

**200 OK**: the same `data` as 4.1.

| Status | `error.code` | `message` |
|---|---|---|
| 404 | `NOT_FOUND` | `Agent not found` |

### 5.2 An agent's limit history

`GET /api/v1/{portal}/agents/:uuid/payment-limit/adjustments?limit=20&cursor=`

**200 OK**: the same shape as 4.2. Super admins see every username. Admins see `null` for super admins, like agents.

### 5.3 Add to or reduce an agent's limit

`POST /api/v1/{portal}/agents/:uuid/payment-limit/adjustments`

| Field | Required | Rules |
|---|---|---|
| `type` | Yes | `add` or `reduce` |
| `amount` | Yes | See section 2 |
| `idempotencyKey` | Yes | See section 2 |
| `note` | No | Up to 255 characters. Shown to the agent |

```bash
curl --location 'http://localhost:5000/api/v1/admin/agents/b35f010e-d406-4e48-bb40-82f2bbd87683/payment-limit/adjustments' \
--header 'Authorization: Bearer <ACCESS_TOKEN>' \
--header 'Content-Type: application/json' \
--data '{
  "type": "add",
  "amount": "15000",
  "idempotencyKey": "7d1e2f3a-4b5c-4d6e-8f9a-0b1c2d3e4f5a",
  "note": "Monthly top-up"
}'
```

**201 Created**
```json
{
  "success": true,
  "message": "Payment limit updated successfully",
  "data": {
    "adjustment": {
      "uuid": "9bb8b0be-9136-4543-88a9-7d54978ff6bd",
      "referenceNo": "LMT20261214QLBZXETU",
      "type": "add",
      "note": "Monthly top-up",
      "createdAt": "2026-12-14T08:35:00.000Z",
      "amount": "15000.00",
      "remainingBefore": "3000.00",
      "remainingAfter": "18000.00",
      "totalAfter": "18000.00",
      "createdBy": { "role": "admin", "username": "priya.admin" }
    },
    "balance": {
      "totalAmount": "18000.00",
      "usedAmount": "0.00",
      "remainingAmount": "18000.00",
      "updatedAt": "2026-12-14T08:35:00.000Z"
    }
  }
}
```

| Status | `error.code` | `message` | Show |
|---|---|---|---|
| 422 | `PAYMENT_LIMIT_EXCEEDED` | `Amount is more than the remaining limit` | "You can reduce at most ₹{remainingAmount}." Then reload 5.1 |
| 404 | `NOT_FOUND` | `Agent not found` | Go back to the agents list |
| 409 | `CONFLICT` | `This idempotency key was already used for a different request` | Create a new key |
| 400 | `VALIDATION_ERROR` | `Validation failed` | Field errors |

### 5.4 Transactions of my agents

`GET /api/v1/{portal}/transactions?limit=20&cursor=&...filters`

The filters are the same as 4.4, plus two more:

| Query | Meaning |
|---|---|
| `agentUuid` | One agent only |
| `adminUuid` | Agents of one admin only (super admins) |

```bash
curl --location 'http://localhost:5000/api/v1/super-admin/transactions?limit=50&date=2026-12-14&status=failed' \
--header 'Authorization: Bearer <ACCESS_TOKEN>'
```

**200 OK**: the same shape as 4.4. Each item has `agent: { uuid, username }`.

| Status | `error.code` | `message` |
|---|---|---|
| 404 | `NOT_FOUND` | `Agent not found` (`agentUuid` isn't an agent you manage) |
| 404 | `NOT_FOUND` | `Admin not found` (`adminUuid` isn't an admin you manage) |

---

## 6. Screens

### 6.1 Agent: Payments page
```
Top cards (API 1):   Total ₹18,000.00 | Used ₹5,000.00 | Remaining ₹13,000.00

Button "Receive payment" → form:
   Amount, Payment method (dropdown), Note (optional)
   On open: idempotencyKey = crypto.randomUUID()
   Submit → API 3 (same key on retry; disable the button while sending)
     201 → toast "Payment recorded. Ref TXN…", update the cards from data.balance,
           add data.transaction to the top of the Transactions tab, close the form
     422 → show the limit message (4.3)
   Disable the form and show "No limit left. Ask your admin to add more." when remaining is "0.00"

Tab "Transactions" (API 4): Date (IST) | Reference | Amount | Method | Status | Remaining before → after
   Filters: quick range chips (Today, Yesterday, 7 days, 30 days, This month, Last month) or a date picker,
   status, method, amount range, hour range, days of week, reference search, sort.
   "Load more" with nextCursor. Reset the cursor whenever a filter changes.

Tab "Limit history" (API 2): Date (IST) | Reference | Added/Reduced | Amount | By | Remaining before → after | New total | Note
   "By": createdBy.username + " (Admin)"; or "Super admin" when createdBy.role = super_admin
   Show "Added" in green (type add), "Reduced" in red (type reduce).
```

### 6.2 Admin and super admin: Agent details → Payment limit
```
Cards (API 5.1): Total | Used | Remaining
Buttons "Add limit" / "Reduce limit" → form: Amount, Note
   On open: idempotencyKey = crypto.randomUUID()
   Reduce: show "You can reduce at most ₹{remainingAmount}"
   Submit → API 5.3 → update the cards from data.balance and add data.adjustment to the history
History table (API 5.2): same columns as the agent's Limit history
Transactions of this agent: API 5.4 with agentUuid
```

### 6.3 Admin and super admin: Transactions page
```
API 5.4: Date (IST) | Reference | Agent | Amount | Method | Status | Remaining after
Filters: the same as 6.1, plus agent and (super admins) admin dropdowns. "Load more" with nextCursor.
```

---

## 7. Backend notes

**Migration:** `20261214113653_add_payment_limits_and_transactions`.
```bash
npx prisma migrate dev        # local
npx prisma migrate deploy     # Railway
```
Never use `prisma db push`: it doesn't create the triggers.

**Tables:**

| Table | Holds |
|---|---|
| `agent_payment_limits` | One row per agent: total, used, remaining |
| `payment_limit_adjustments` | Every add and reduce |
| `transactions` | Every payment, with its IST hour and day of week for the peak-hour filters |
| `transaction_hourly_stats` | Count and amount per agent, IST hour, method and status. The charts read only this table. |

**Database rules (in the migration, run inside MySQL):**
- **Triggers that do the math:** `payment_limit_adjustments_before_insert` and `transactions_before_insert`.
- **Trigger that keeps the chart totals:** `transactions_after_insert` adds every payment to `transaction_hourly_stats`, in the same database transaction.
- **Triggers that block changes:** `UPDATE` and `DELETE` are blocked on both history tables, and `DELETE` is blocked on `agent_payment_limits`.
- **CHECK constraints:** amounts are never negative, payment and adjustment amounts are always above 0, and `remaining = total - used` always holds.
- **Viewing the triggers:** `SHOW TRIGGERS;`

**Railway:** if the database user isn't `root` and binary logging is on, creating triggers needs `log_bin_trust_function_creators = 1` or the `SUPER` privilege.
