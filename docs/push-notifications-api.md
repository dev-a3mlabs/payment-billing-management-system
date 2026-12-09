# Phone Notifications (ntfy) API

Users can get **phone push notifications** about their own account: every login (device, location, time) and security alerts. Pushes are delivered through the free **ntfy** app (Android / iOS) from our own ntfy server.

Phone notifications are **off by default**. Each user turns them on in their own profile.

`{portal}` is `super-admin`, `admin` or `agent`. All APIs need the user's access token.

| # | API | Purpose |
|---|---|---|
| 1 | `GET /api/v1/{portal}/profile/push` | Status, and the subscribe details when on |
| 2 | `POST /api/v1/{portal}/profile/push` | Turn on |
| 3 | `POST /api/v1/{portal}/profile/push/test` | Send a test push |
| 4 | `DELETE /api/v1/{portal}/profile/push` | Turn off |

---

## 1. When a push is sent

Only to the account owner.

| Event | Title | Priority |
|---|---|---|
| Successful login | `New login to your account` | Normal |
| Login from a new device | `Login from a new device` | High |
| Login from a new location | `Login from a new location` | High |
| Both | `Login from a new device and location` | High |
| Impossible travel | `Unusual login activity` | Urgent |
| Every wrong password | `Wrong password entered` | High |
| Every wrong MFA code (the password was correct) | `Wrong verification code entered` | Urgent |
| Account locked after too many wrong attempts | `Your account was locked` | Urgent |
| 10 wrong passwords in 15 minutes | `Failed login attempts` | High |
| Username, email or mobile changed | `Your account details were changed` | High |
| Test | `Test notification` | Normal |

Example login push:
```
New login to your account
Chrome 131 on Windows 10 (desktop)
Mumbai, IN
8 Dec 2026, 10:42 am IST
Not you? Open the panel and log out this device.
```

- Times are always **IST**. IP addresses are **never** included.
- Tapping a push opens the panel (`APP_URL`). The user logs in as usual.
- Pushes are extra. The in-app bell and live notifications work the same as before.
- The same alerts can also go to Telegram, which is set up separately: see `docs/telegram-notifications-api.md`.

---

## 2. Get status

`GET /api/v1/{portal}/profile/push`

```bash
curl --location 'http://localhost:5000/api/v1/admin/profile/push' \
--header 'Authorization: Bearer <ACCESS_TOKEN>'
```

**200 OK** (off)
```json
{
  "success": true,
  "message": "Phone notification settings retrieved successfully",
  "data": { "enabled": false }
}
```

**200 OK** (on)
```json
{
  "success": true,
  "message": "Phone notification settings retrieved successfully",
  "data": {
    "enabled": true,
    "serverUrl": "https://ntfy.example.com",
    "topic": "pb_Xq3k9TzV1mPa7Lw2Nc8Rb5Hd0Yf4Gs6E",
    "topicUrl": "https://ntfy.example.com/pb_Xq3k9TzV1mPa7Lw2Nc8Rb5Hd0Yf4Gs6E",
    "qrCode": "data:image/png;base64,iVBORw0KGgo..."
  }
}
```

---

## 3. Turn on

`POST /api/v1/{portal}/profile/push` (no body)

```bash
curl --location --request POST 'http://localhost:5000/api/v1/admin/profile/push' \
--header 'Authorization: Bearer <ACCESS_TOKEN>'
```

**201 Created**
```json
{
  "success": true,
  "message": "Phone notifications enabled successfully",
  "data": {
    "serverUrl": "https://ntfy.example.com",
    "topic": "pb_Xq3k9TzV1mPa7Lw2Nc8Rb5Hd0Yf4Gs6E",
    "topicUrl": "https://ntfy.example.com/pb_Xq3k9TzV1mPa7Lw2Nc8Rb5Hd0Yf4Gs6E",
    "qrCode": "data:image/png;base64,iVBORw0KGgo..."
  }
}
```

| Status | `error.code` | `message` |
|---|---|---|
| 409 | `CONFLICT` | `Phone notifications are already enabled` |

---

## 4. Send a test push

`POST /api/v1/{portal}/profile/push/test` (no body)

```bash
curl --location --request POST 'http://localhost:5000/api/v1/admin/profile/push/test' \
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
| 400 | `BAD_REQUEST` | `Phone notifications are not enabled` |
| 429 | `TOO_MANY_REQUESTS` | `Please wait a few seconds before sending another test notification` (1 test per 30 seconds) |
| 503 | `SERVICE_UNAVAILABLE` | `Could not send the test notification. Please try again later.` |

---

## 5. Turn off

`DELETE /api/v1/{portal}/profile/push`

```bash
curl --location --request DELETE 'http://localhost:5000/api/v1/admin/profile/push' \
--header 'Authorization: Bearer <ACCESS_TOKEN>'
```

**200 OK**
```json
{
  "success": true,
  "message": "Phone notifications disabled successfully",
  "data": null
}
```

| Status | `error.code` | `message` |
|---|---|---|
| 400 | `BAD_REQUEST` | `Phone notifications are not enabled` |

The topic is deleted. Turning on again gives a **new** topic, and the phone must subscribe again. Tell the user to remove the old subscription in the ntfy app.

---

## 6. Frontend screen: Profile → Phone notifications

### When off
- Text: "Get a notification on your phone every time someone logs in to your account, and for security alerts."
- Button **Enable** → call API 3.

### When on (after Enable, or from API 2)
Show these steps:

1. "Install the **ntfy** app on your phone (Play Store / App Store)."
2. "In the app, tap **+**, turn on **Use another server**, and enter:"
   - **Server:** `serverUrl` (with a copy button)
   - **Topic:** `topic` (with a copy button)
3. Show `qrCode` as an image: `<img src={qrCode} alt="Subscribe QR code" />`. It holds `topicUrl`. Scanning it with the phone camera opens the topic in the phone's browser; it's a quick way to get the details onto the phone.
4. "Tap **Subscribe**. On Android, allow notifications and allow the app to run in the background."
5. Button **Send test notification** → API 4. On 200, show "Test sent. Check your phone." On 429 or 503, show the `message`.
6. Button **Disable** → confirm "You will stop getting phone notifications." → API 5.

### Security rules
- **The topic is a secret.** Anyone who knows it can read this user's pushes. Show it only on this screen. Never log it, never put it in a URL of our app, and never store it in local storage.
- Don't show the topic, server URL or QR code to anyone other than the logged-in user.
