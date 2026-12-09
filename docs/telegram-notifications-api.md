# Telegram Notifications API

Users can get the same alerts as phone notifications (ntfy) in **Telegram**: every login, wrong password, wrong verification code, account lock, failed login attempts and account changes. The full event list is in `docs/push-notifications-api.md`, section 1.

- **Off by default.** Each user connects it from their own profile.
- ntfy and Telegram work **independently**. A user can turn on one, both, or neither.
- Alerts come as messages from our bot. They show as a normal Telegram notification and stay in the chat with the bot, on the phone, Telegram Desktop and Telegram Web.
- No phone number is needed. Times are always **IST**. IP addresses are **never** included.

`{portal}` is `super-admin`, `admin` or `agent`. All profile APIs need the user's access token.

| # | API | Purpose |
|---|---|---|
| 1 | `GET /api/v1/{portal}/profile/telegram` | Status |
| 2 | `POST /api/v1/{portal}/profile/telegram` | Create a connect link |
| 3 | `POST /api/v1/{portal}/profile/telegram/test` | Send a test message |
| 4 | `DELETE /api/v1/{portal}/profile/telegram` | Turn off |
| - | `POST /api/v1/telegram/webhook` | Called by Telegram only, not by the frontend |

---

## 1. How connecting works

1. The user clicks **Connect Telegram**, and the frontend calls API 2.
2. The backend returns a one-time `link` (`https://t.me/<bot>?start=<code>`) and a `qrCode`. The link works **once**, for **10 minutes**.
3. The user opens the link (tap on the phone, or scan the QR from the computer). Telegram opens the bot, and the user taps **Start**.
4. Telegram calls our webhook. The backend links the user's Telegram chat, and the bot replies: "✅ Connected. You'll get login and security alerts for your account here."
5. The frontend calls API 1 again; `enabled` is now `true`.

Example alert in Telegram:
```
🔒 New login to your account
Chrome 131 on Windows 10 (desktop)
Mumbai, IN
8 Dec 2026, 10:42 am IST
Not you? Open the panel and log out this device.
```

If the user blocks the bot in Telegram, the link is removed automatically at the next alert, and API 1 shows `enabled: false`.

---

## 2. Get status

`GET /api/v1/{portal}/profile/telegram`

```bash
curl --location 'http://localhost:5000/api/v1/admin/profile/telegram' \
--header 'Authorization: Bearer <ACCESS_TOKEN>'
```

**200 OK**
```json
{
  "success": true,
  "message": "Telegram notification settings retrieved successfully",
  "data": { "enabled": true }
}
```

---

## 3. Create a connect link

`POST /api/v1/{portal}/profile/telegram` (no body)

```bash
curl --location --request POST 'http://localhost:5000/api/v1/admin/profile/telegram' \
--header 'Authorization: Bearer <ACCESS_TOKEN>'
```

**201 Created**
```json
{
  "success": true,
  "message": "Telegram link created successfully",
  "data": {
    "link": "https://t.me/paybilling_alerts_bot?start=Xq3k9TzV1mPa7Lw2Nc8Rb5Hd0Yf4Gs6E",
    "qrCode": "data:image/png;base64,iVBORw0KGgo...",
    "expiresAt": "2026-12-08T10:52:00.000Z"
  }
}
```

Calling it again gives a new link, and the old one stops working.

| Status | `error.code` | `message` |
|---|---|---|
| 409 | `CONFLICT` | `Telegram notifications are already enabled` |

---

## 4. Send a test message

`POST /api/v1/{portal}/profile/telegram/test` (no body)

```bash
curl --location --request POST 'http://localhost:5000/api/v1/admin/profile/telegram/test' \
--header 'Authorization: Bearer <ACCESS_TOKEN>'
```

**200 OK**
```json
{
  "success": true,
  "message": "Test notification sent successfully",
  "data": null
}
```

| Status | `error.code` | `message` |
|---|---|---|
| 400 | `BAD_REQUEST` | `Telegram notifications are not enabled` |
| 429 | `TOO_MANY_REQUESTS` | `Please wait a few seconds before sending another test notification` (1 test per 30 seconds) |
| 503 | `SERVICE_UNAVAILABLE` | `Could not send the test notification. Please try again later.` |

---

## 5. Turn off

`DELETE /api/v1/{portal}/profile/telegram`

```bash
curl --location --request DELETE 'http://localhost:5000/api/v1/admin/profile/telegram' \
--header 'Authorization: Bearer <ACCESS_TOKEN>'
```

**200 OK**
```json
{
  "success": true,
  "message": "Telegram notifications disabled successfully",
  "data": null
}
```

| Status | `error.code` | `message` |
|---|---|---|
| 400 | `BAD_REQUEST` | `Telegram notifications are not enabled` |

To turn it on again, the user connects again (API 3).

---

## 6. Frontend screen: Profile → Telegram notifications

### When off
- Text: "Get login and security alerts in Telegram."
- Button **Connect Telegram** → API 3. Then show:
  - Button **Open Telegram**: opens `link` in a new tab (`window.open(link, '_blank')`).
  - `<img src={qrCode} alt="Connect Telegram QR code" />` with "Or scan with your phone camera."
  - "In Telegram, tap **Start**. This link works for 10 minutes."
  - Button **I've tapped Start** → API 1. If `enabled` is still `false`, show "Not connected yet. Tap Start in Telegram, or create a new link."

### When on
- Text: "Connected. Alerts are sent to your Telegram."
- Button **Send test message** → API 4. On 200, show "Test sent. Check Telegram." On 429 or 503, show the `message`.
- Button **Disable** → confirm "You will stop getting Telegram alerts." → API 5.

### Security rules
- The `link` connects **your account's alerts** to whoever opens it first. Show it only to the logged-in user, never log it, and never store it.

---

## 7. Setup (backend)

### Create the bot (one time)
1. In Telegram, open **@BotFather** (blue verified tick) → `/newbot`.
2. Name: e.g. `PayBilling Alerts`. Username: must end with `bot`, e.g. `paybilling_alerts_bot`.
3. Copy the token. If it ever leaks: `/revoke` in BotFather, then update `.env`.

### `.env`
```
TELEGRAM_BOT_TOKEN="<token from BotFather>"
TELEGRAM_BOT_USERNAME="paybilling_alerts_bot"
TELEGRAM_WEBHOOK_SECRET="<random secret>"
```
Generate the secret with:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

### Register the webhook
Telegram must reach the backend over **HTTPS**: Railway in production, ngrok locally (`ngrok http 5000`). Run this once per environment, and again whenever the URL or the secret changes:
```bash
curl -X POST "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://<backend-domain>/api/v1/telegram/webhook",
    "secret_token": "<TELEGRAM_WEBHOOK_SECRET>",
    "allowed_updates": ["message"],
    "drop_pending_updates": true
  }'
```
Check it with `https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/getWebhookInfo`. `last_error_message` should be empty.

A bot has **one** webhook. Use a separate bot for local testing, so local tests don't take over the production webhook.
