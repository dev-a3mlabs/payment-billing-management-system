# Multiple Super Admins: Frontend Guide

This document is everything the frontend needs for multiple super admins: the roles, every API with its request and responses, and the screens and flows to build.

Base URL: `http://localhost:5000/api/v1/super-admin` (production: the Railway domain). Every API except login needs `Authorization: Bearer <ACCESS_TOKEN>`.

---

## 1. Concepts

There is **one main super admin** and any number of **super admins**. Everyone logs in on the **same super admin login screen** with the same login APIs.

```
Main super admin
 ├─ Super admin A ── Admins ── Agents
 ├─ Super admin B ── Admins ── Agents
 └─ Main's own admins ── Agents
```

| Who | Sees and manages |
|---|---|
| **Main super admin** (`isMain: true`) | Every super admin, every admin, every agent |
| **Super admin** (`isMain: false`) | Only the admins they created, and those admins' agents |

Rules the UI must follow:

- An admin belongs to the super admin who **created** it. When the main creates an admin, it belongs to the main.
- The main super admin never appears in any list and can't be managed by anyone.
- A user outside your scope returns **404 `User not found`**, the same as a user that doesn't exist. Show a normal "not found" message.
- Permissions, grants, login reports, security alerts and change requests work exactly as before, but each super admin only sees their own tree.
- Every super admin must set up **MFA** at first login. There are no device-limit or lockout policies for super admins.
- Every super admin changes their own username, email and mobile directly (section 7.6).

---

## 2. API list

| # | API | Who | Section |
|---|---|---|---|
| 1 | `POST /auth/login` | Everyone | 4.1 |
| 2 | `POST /auth/login/mfa` | Everyone | 4.2 |
| 3 | `POST /super-admins` | **Main only** | 5.1 |
| 4 | `GET /super-admins` | **Main only** | 5.2 |
| 5 | `PATCH /users/:uuid/status` | Main: super admins. Everyone: own admins and agents | 6.1 |
| 6 | `DELETE /users/:uuid` | Same as 5 | 6.2 |
| 7 | `GET /users/:uuid/sessions` | Same as 5 | 6.3 |
| 8 | `DELETE /users/:uuid/sessions` | Same as 5 | 6.4 |
| 9 | `DELETE /users/:uuid/sessions/:sessionUuid` | Same as 5 | 6.5 |
| 10 | `POST /users/:uuid/unlock` | Same as 5 | 6.6 |
| 11 | `GET /users/:uuid/mfa` | Same as 5 | 6.7 |
| 12 | `DELETE /users/:uuid/mfa` | Same as 5 | 6.8 |
| 13 | `GET /users/check-username` | Everyone | 7.1 |
| 14 | `GET /temp-password` | Everyone | 7.2 |
| 15 | `POST /users` | Everyone (scoped) | 7.3 |
| 16 | `GET /admins` | Everyone (scoped) | 7.4 |
| 17 | `GET /:uuid/agents` | Everyone (scoped) | 7.5 |
| 18 | `PATCH /profile/account` | Everyone (own account) | 7.6 |
| 19 | Permissions, grants, login reports, security alerts, change requests, notifications | Everyone (scoped) | 8 |

---

## 3. Error format

Every error has this shape:
```json
{
  "success": false,
  "message": "User not found",
  "error": { "code": "NOT_FOUND" }
}
```
Validation errors also have `details`:
```json
{
  "success": false,
  "message": "Validation failed",
  "error": {
    "code": "VALIDATION_ERROR",
    "details": [{ "field": "username", "message": "Username must be at least 3 characters" }]
  }
}
```

Errors that can come from **any** super admin API:

| Status | `error.code` | Frontend action |
|---|---|---|
| 401 | `TOKEN_EXPIRED` | Refresh the token, then retry (see `frontend-session-handling.md`) |
| 401 | `INVALID_TOKEN` | Log out and go to login |
| 403 | `MFA_SETUP_REQUIRED` | Go to the MFA setup screen (see `mfa-api.md`) |
| 403 | `FORBIDDEN` | Show "You don't have access to this." |

---

## 4. Login

The flow and the errors are the same as before (see `mfa-api.md`). **One new field: `user.isMain`.**

### 4.1 Login, step 1

`POST /auth/login`

```bash
curl --location 'http://localhost:5000/api/v1/super-admin/auth/login' \
--header 'Content-Type: application/json' \
--data '{
  "username": "mainadmin",
  "password": "Str0ng@Pass",
  "eventId": "<FINGERPRINT_EVENT_ID>",
  "IdentityToken": "<TURNSTILE_TOKEN>"
}'
```

**200 OK** (MFA is on, which is always the case for a super admin after setup)
```json
{
  "success": true,
  "message": "MFA code required",
  "data": {
    "mfaRequired": true,
    "mfaToken": "kQ3n0b8hY9sJ2l7cXwVr5mPz1aEuT6dFgHiK4oNqLs0"
  }
}
```

**200 OK** (first login of a new super admin: MFA not set up yet)
```json
{
  "success": true,
  "message": "Password change required",
  "data": {
    "mfaRequired": false,
    "mustChangePassword": true,
    "mfaSetupRequired": true,
    "accessToken": "<ACCESS_TOKEN>",
    "refreshToken": "<REFRESH_TOKEN>",
    "user": {
      "uuid": "6f1c2a7e-4b1d-4c8e-9a51-2f7d3e8b9c10",
      "username": "rahul.sa",
      "email": null,
      "firstName": null,
      "lastName": null,
      "role": "super_admin",
      "isMain": false,
      "countryCode": null,
      "mobileNumber": null,
      "status": "active"
    }
  }
}
```

### 4.2 Login, step 2 (MFA code)

`POST /auth/login/mfa`

```bash
curl --location 'http://localhost:5000/api/v1/super-admin/auth/login/mfa' \
--header 'Content-Type: application/json' \
--data '{
  "mfaToken": "kQ3n0b8hY9sJ2l7cXwVr5mPz1aEuT6dFgHiK4oNqLs0",
  "code": "482913",
  "eventId": "<NEW_FINGERPRINT_EVENT_ID>"
}'
```

**200 OK**
```json
{
  "success": true,
  "message": "Login successful",
  "data": {
    "mfaRequired": false,
    "mustChangePassword": false,
    "mfaSetupRequired": false,
    "accessToken": "<ACCESS_TOKEN>",
    "refreshToken": "<REFRESH_TOKEN>",
    "user": {
      "uuid": "1d2e3f40-5a6b-4c7d-8e9f-0a1b2c3d4e5f",
      "username": "mainadmin",
      "email": "main@example.com",
      "firstName": "Dev",
      "lastName": null,
      "role": "super_admin",
      "isMain": true,
      "countryCode": "+91",
      "mobileNumber": "9876543210",
      "status": "active"
    }
  }
}
```

### 4.3 What to do with `isMain`

- Save `user` (including `isMain`) with the rest of the login state, the same way you save it today. The refresh API doesn't return `user`, so keep it from the login response.
- `isMain: true` → show the **Super admins** menu and the super admin options on user screens (section 9).
- `isMain: false` → hide them.
- `isMain` only controls what the UI shows. The backend checks it on every request. If a normal super admin calls a main-only API anyway, it returns 403 `FORBIDDEN` (APIs 3 and 4) or 404 `User not found` (APIs 5–12 with a super admin's uuid).

---

## 5. Super admins (main only)

### 5.1 Create a super admin

`POST /super-admins`

| Field | Rules |
|---|---|
| `username` | 3–30 characters; lowercase letters, numbers, `_` and `.`; starts with a letter; doesn't end with `.` |
| `password` | Same rules as every password. Use API 14 to generate a temporary one |

```bash
curl --location 'http://localhost:5000/api/v1/super-admin/super-admins' \
--header 'Authorization: Bearer <ACCESS_TOKEN>' \
--header 'Content-Type: application/json' \
--data '{ "username": "rahul.sa", "password": "kP7#mW2qXa9z" }'
```

**201 Created**
```json
{
  "success": true,
  "message": "Super admin created successfully",
  "data": {
    "uuid": "6f1c2a7e-4b1d-4c8e-9a51-2f7d3e8b9c10",
    "username": "rahul.sa",
    "role": "super_admin",
    "mustChangePassword": true,
    "createdAt": "2026-12-09T09:30:00.000Z"
  }
}
```

| Status | `error.code` | `message` |
|---|---|---|
| 400 | `VALIDATION_ERROR` | `Validation failed` (see `details`) |
| 403 | `FORBIDDEN` | `Forbidden` (not the main) |
| 409 | `USERNAME_TAKEN` | `Username already taken` |

Share the username and the temporary password with the new super admin. At first login they must change the password and set up MFA.

### 5.2 List super admins

`GET /super-admins`

```bash
curl --location 'http://localhost:5000/api/v1/super-admin/super-admins' \
--header 'Authorization: Bearer <ACCESS_TOKEN>'
```

**200 OK**
```json
{
  "success": true,
  "message": "Super admins retrieved successfully",
  "data": [
    {
      "uuid": "6f1c2a7e-4b1d-4c8e-9a51-2f7d3e8b9c10",
      "username": "rahul.sa",
      "role": "super_admin",
      "status": "active",
      "createdAt": "2026-12-09T09:30:00.000Z",
      "firstName": "Rahul",
      "lastName": "Sharma",
      "email": "rahul@example.com",
      "countryCode": "+91",
      "mobileNumber": "9123456780",
      "security": { "failedLoginAttempts": 0, "lockedAt": null },
      "adminCount": 3,
      "activeDevices": 1
    }
  ]
}
```

| Field | Meaning |
|---|---|
| `status` | `active`, `inactive` or `suspended`. Deleted super admins aren't listed |
| `security` | `null` if the user never had a failed login |
| `adminCount` | Admins owned by this super admin (not deleted) |
| `activeDevices` | Devices currently logged in |

| Status | `error.code` | `message` |
|---|---|---|
| 403 | `FORBIDDEN` | `Forbidden` (not the main) |

---

## 6. Managing one user

These APIs work on any user in your scope:
- **Main:** super admins, admins, agents.
- **Super admin:** own admins and their agents.

Any other `uuid` → **404 `NOT_FOUND`, `User not found`**. An invalid `uuid` → 400 `VALIDATION_ERROR`.

### 6.1 Change status

`PATCH /users/:uuid/status`

```bash
curl --location --request PATCH 'http://localhost:5000/api/v1/super-admin/users/6f1c2a7e-4b1d-4c8e-9a51-2f7d3e8b9c10/status' \
--header 'Authorization: Bearer <ACCESS_TOKEN>' \
--header 'Content-Type: application/json' \
--data '{ "status": "inactive" }'
```
`status`: `active`, `inactive` or `suspended`.

**200 OK**
```json
{ "success": true, "message": "User status updated successfully", "data": null }
```

What happens:

| Target | Changed to | Effect |
|---|---|---|
| Any user | `inactive` / `suspended` | Logged out of every device |
| **Super admin** | `inactive` / `suspended` | **Also:** all their active admins and those admins' agents become `inactive` and are logged out |
| **Super admin** | `active` | Only the super admin is turned on. Their admins and agents **stay inactive**; turn each one on with this API |
| Admin | `inactive` / `suspended` | Their agents can't log in until the admin is active again (as before) |

Sending the user's current status again returns 200 and changes nothing.

### 6.2 Delete

`DELETE /users/:uuid`

```bash
curl --location --request DELETE 'http://localhost:5000/api/v1/super-admin/users/6f1c2a7e-4b1d-4c8e-9a51-2f7d3e8b9c10' \
--header 'Authorization: Bearer <ACCESS_TOKEN>'
```

**200 OK**
```json
{ "success": true, "message": "User deleted successfully", "data": null }
```

| Target | Effect |
|---|---|
| **Super admin** | Deleted. All their active admins and agents become `inactive` and are logged out. Only the main can see those admins afterwards and turn them back on |
| Admin | Deleted together with their agents (as before) |
| Agent | Deleted |

A deleted user disappears from every list, and its `uuid` returns 404 afterwards.

### 6.3 List a user's devices

`GET /users/:uuid/sessions`

```bash
curl --location 'http://localhost:5000/api/v1/super-admin/users/6f1c2a7e-4b1d-4c8e-9a51-2f7d3e8b9c10/sessions' \
--header 'Authorization: Bearer <ACCESS_TOKEN>'
```

**200 OK**
```json
{
  "success": true,
  "message": "User sessions retrieved successfully",
  "data": [
    {
      "uuid": "a8b7c6d5-e4f3-4a2b-9c1d-0e9f8a7b6c5d",
      "portal": "super_admin",
      "ipAddress": "103.21.58.14",
      "createdAt": "2026-12-09T08:00:00.000Z",
      "lastActiveAt": "2026-12-09T09:41:00.000Z",
      "browserName": "Chrome",
      "browserVersion": "131.0.0.0",
      "os": "Windows",
      "osVersion": "10",
      "deviceType": "desktop",
      "deviceBrand": null,
      "deviceModel": null,
      "city": "Mumbai",
      "countryCode": "IN",
      "isCurrent": false
    }
  ]
}
```

### 6.4 Log a user out of every device

`DELETE /users/:uuid/sessions`

```bash
curl --location --request DELETE 'http://localhost:5000/api/v1/super-admin/users/6f1c2a7e-4b1d-4c8e-9a51-2f7d3e8b9c10/sessions' \
--header 'Authorization: Bearer <ACCESS_TOKEN>'
```

**200 OK**
```json
{ "success": true, "message": "User logged out from all devices successfully", "data": null }
```

### 6.5 Log a user out of one device

`DELETE /users/:uuid/sessions/:sessionUuid`

```bash
curl --location --request DELETE 'http://localhost:5000/api/v1/super-admin/users/6f1c2a7e-4b1d-4c8e-9a51-2f7d3e8b9c10/sessions/a8b7c6d5-e4f3-4a2b-9c1d-0e9f8a7b6c5d' \
--header 'Authorization: Bearer <ACCESS_TOKEN>'
```

**200 OK**
```json
{ "success": true, "message": "Device logged out successfully", "data": null }
```

| Status | `error.code` | `message` |
|---|---|---|
| 404 | `NOT_FOUND` | `Session not found` |

### 6.6 Unlock

`POST /users/:uuid/unlock`

```bash
curl --location --request POST 'http://localhost:5000/api/v1/super-admin/users/6f1c2a7e-4b1d-4c8e-9a51-2f7d3e8b9c10/unlock' \
--header 'Authorization: Bearer <ACCESS_TOKEN>'
```

**200 OK** (also when the user wasn't locked)
```json
{ "success": true, "message": "User unlocked successfully", "data": null }
```

Super admins are never locked by wrong passwords. Show **Unlock** only when `security.lockedAt` is not `null`.

### 6.7 MFA status

`GET /users/:uuid/mfa`

```bash
curl --location 'http://localhost:5000/api/v1/super-admin/users/6f1c2a7e-4b1d-4c8e-9a51-2f7d3e8b9c10/mfa' \
--header 'Authorization: Bearer <ACCESS_TOKEN>'
```

**200 OK**
```json
{
  "success": true,
  "message": "User MFA status retrieved successfully",
  "data": { "enabled": true, "required": true }
}
```
For a super admin, `required` is always `true`.

### 6.8 Reset MFA

`DELETE /users/:uuid/mfa`

```bash
curl --location --request DELETE 'http://localhost:5000/api/v1/super-admin/users/6f1c2a7e-4b1d-4c8e-9a51-2f7d3e8b9c10/mfa' \
--header 'Authorization: Bearer <ACCESS_TOKEN>'
```

**200 OK** (also when MFA wasn't on)
```json
{ "success": true, "message": "User MFA reset successfully", "data": null }
```
The user is logged out everywhere and must set up MFA again at the next login. Use it when someone lost their phone and their recovery codes.

---

## 7. Creating and listing admins and agents

### 7.1 Check a username

`GET /users/check-username?username=rahul.sa`

```bash
curl --location 'http://localhost:5000/api/v1/super-admin/users/check-username?username=rahul.sa' \
--header 'Authorization: Bearer <ACCESS_TOKEN>'
```

**200 OK** (free)
```json
{
  "success": true,
  "message": "Username is available",
  "data": { "username": "rahul.sa", "available": true, "suggestions": [] }
}
```

**200 OK** (taken)
```json
{
  "success": true,
  "message": "Username is already taken",
  "data": { "username": "rahul.sa", "available": false, "suggestions": ["rahul.sa1", "rahul.sa_1", "rahul.sa.1"] }
}
```

Usernames are unique across **all** users, so use this for super admins, admins and agents alike.

### 7.2 Generate a temporary password

`GET /temp-password`

```bash
curl --location 'http://localhost:5000/api/v1/super-admin/temp-password' \
--header 'Authorization: Bearer <ACCESS_TOKEN>'
```

**200 OK**
```json
{ "success": true, "message": "Temporary password generated", "data": { "password": "kP7#mW2qXa9z" } }
```

### 7.3 Create an admin or agent

`POST /users`

Admin:
```bash
curl --location 'http://localhost:5000/api/v1/super-admin/users' \
--header 'Authorization: Bearer <ACCESS_TOKEN>' \
--header 'Content-Type: application/json' \
--data '{ "role": "admin", "username": "priya.admin", "password": "kP7#mW2qXa9z" }'
```

Agent (`adminUuid` must be an **active admin in your scope**):
```bash
curl --location 'http://localhost:5000/api/v1/super-admin/users' \
--header 'Authorization: Bearer <ACCESS_TOKEN>' \
--header 'Content-Type: application/json' \
--data '{ "role": "agent", "username": "amit.agent", "password": "kP7#mW2qXa9z", "adminUuid": "0b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e" }'
```

**201 Created**
```json
{
  "success": true,
  "message": "User created successfully",
  "data": {
    "uuid": "9e8d7c6b-5a4f-4e3d-8c2b-1a0f9e8d7c6b",
    "username": "priya.admin",
    "role": "admin",
    "mustChangePassword": true,
    "createdAt": "2026-12-09T09:45:00.000Z"
  }
}
```

| Status | `error.code` | `message` |
|---|---|---|
| 400 | `VALIDATION_ERROR` | `Validation failed` |
| 400 | `INVALID_ADMIN` | `Admin not found or not active` (the admin isn't in your scope, or isn't active) |
| 409 | `USERNAME_TAKEN` | `Username already taken` |

The new admin belongs to **you**, the logged-in super admin. When the main creates an admin, it belongs to the main. To create admins for another super admin, that super admin must create them.

### 7.4 List admins

`GET /admins`

```bash
curl --location 'http://localhost:5000/api/v1/super-admin/admins' \
--header 'Authorization: Bearer <ACCESS_TOKEN>'
```

**200 OK.** The main gets **all** admins; a super admin gets only **their own**.
```json
{
  "success": true,
  "message": "Admins retrieved successfully",
  "data": [
    {
      "uuid": "0b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e",
      "username": "priya.admin",
      "role": "admin",
      "status": "active",
      "createdAt": "2026-12-09T09:45:00.000Z",
      "firstName": "Priya",
      "lastName": null,
      "email": null,
      "countryCode": null,
      "mobileNumber": null,
      "security": null,
      "activeDevices": 0
    }
  ]
}
```

### 7.5 List an admin's agents

`GET /:uuid/agents?page=1` (`:uuid` is the admin's uuid; 10 per page)

```bash
curl --location 'http://localhost:5000/api/v1/super-admin/0b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e/agents?page=1' \
--header 'Authorization: Bearer <ACCESS_TOKEN>'
```

**200 OK**
```json
{
  "success": true,
  "message": "Agents retrieved successfully",
  "data": {
    "agents": [
      {
        "uuid": "9e8d7c6b-5a4f-4e3d-8c2b-1a0f9e8d7c6b",
        "username": "amit.agent",
        "firstName": null,
        "lastName": null,
        "email": null,
        "status": "active",
        "createdAt": "2026-12-09T09:50:00.000Z",
        "updatedAt": "2026-12-09T09:50:00.000Z",
        "activeDevices": 0
      }
    ],
    "pagination": { "page": 1, "pageSize": 10, "totalItems": 1, "totalPages": 1 }
  }
}
```

| Status | `error.code` | `message` |
|---|---|---|
| 404 | `NOT_FOUND` | `Admin not found` (not an admin in your scope) |

### 7.6 Change own account (every super admin)

`PATCH /profile/account`. Send only the fields that change; `countryCode` and `mobileNumber` go together.

```bash
curl --location --request PATCH 'http://localhost:5000/api/v1/super-admin/profile/account' \
--header 'Authorization: Bearer <ACCESS_TOKEN>' \
--header 'Content-Type: application/json' \
--data '{ "email": "rahul.new@example.com" }'
```

**200 OK**
```json
{ "success": true, "message": "Account updated successfully. Your other devices have been logged out.", "data": null }
```

| Status | `error.code` | `message` |
|---|---|---|
| 400 | `BAD_REQUEST` | `New value must be different from the current one` |
| 409 | `USERNAME_TAKEN` | `Username already taken` |
| 409 | `EMAIL_TAKEN` | `Email already in use` |
| 409 | `MOBILE_TAKEN` | `Mobile number already in use` |

After a username, email or mobile change, update the saved `user` in the frontend.

---

## 8. Existing APIs: only the scope changed

The requests and responses are **unchanged**; see the linked docs. The only difference is **whose data comes back**.

| APIs | Doc | Main gets | Super admin gets |
|---|---|---|---|
| `GET/PUT /users/:uuid/permissions`, `DELETE /users/:uuid/permissions/:key`, `DELETE /users/:uuid/permissions/:key/lock`, `GET /permissions` | `permission-grants-api.md` | Any admin or agent | Own admins and their agents; others → 404 |
| `GET/PUT /users/:uuid/grants` | `permission-grants-api.md` | Any admin | Own admins; others → 404 |
| `GET /login-reports`, `/login-reports/summary`, `/login-reports/export` | `login-reports-api.md` | Everyone, **including super admins' logins** and failed logins with unknown usernames | Own admins and their agents |
| `GET /security-alerts`, `PATCH /security-alerts/:id/resolve` | `login-reports-api.md` | Everyone, including super admins | Own admins and their agents |
| `/change-requests/...` | `change-requests-api.md` | Every request | Requests of own admins and their agents |
| `/notifications/...` | `frontend-change-requests-notifications.md` | Own notifications | Own notifications |

Who gets the **change-request notification**:

| Request from | Notified |
|---|---|
| Agent with an active admin | The admin (as before) |
| Agent whose admin isn't active | The super admin who owns the admin; the main if that super admin isn't active |
| Admin | Their super admin; the main if that super admin isn't active |

---

## 9. Screens and flows

### 9.1 After login
```
Login → MFA code → save tokens + user (with isMain)
  ├─ mustChangePassword → change-password screen
  ├─ mfaSetupRequired   → MFA setup screen
  └─ otherwise          → dashboard
        isMain = true  → sidebar shows "Super admins"
        isMain = false → sidebar doesn't
```

### 9.2 "Super admins" page (main only)
```
GET /super-admins → table
  Columns: Username, Name, Email, Mobile, Status, Admins (adminCount), Devices (activeDevices), Created
  Row actions:
    View devices       → GET /users/:uuid/sessions  (logout one: DELETE .../sessions/:sessionUuid,
                                                     logout all: DELETE .../sessions)
    Activate           → PATCH /users/:uuid/status { "status": "active" }    (only when not active)
    Deactivate/Suspend → confirm (9.4) → PATCH /users/:uuid/status
    Reset MFA          → confirm → DELETE /users/:uuid/mfa
    Delete             → confirm (9.4) → DELETE /users/:uuid
  Button "Add super admin" → 9.3
After every action, reload the table.
```

### 9.3 "Add super admin" form (main only)
```
Username  → on blur: GET /users/check-username?username=...
            taken → show "Username taken" and the suggestions as clickable chips
Password  → button "Generate": GET /temp-password → fill the field, with Copy
Submit    → POST /super-admins
            201 → show "Super admin created. Share the username and temporary password." with Copy,
                  then go back to the list
            409 USERNAME_TAKEN → error under Username
            400 VALIDATION_ERROR → show each details[].message under its field
```

### 9.4 Confirm dialogs
- **Deactivate or suspend a super admin:** "All admins and agents of {username} will be deactivated and logged out. They will not be turned back on automatically when {username} is activated again."
- **Delete a super admin:** "{username} will be deleted. All their admins and agents will be deactivated and logged out. This can't be undone."
- **Activate a super admin** (after success): "{username} is active again. Their admins and agents are still inactive; activate them from the Admins page."

### 9.5 Admins page (everyone)
- `GET /admins` shows only admins this user may manage, so no frontend filtering is needed.
- "Add admin" → `POST /users { role: "admin" }`. The admin belongs to the logged-in super admin.
- "Add agent" → the admin dropdown comes from `GET /admins`, keeping only `status: "active"` → `POST /users { role: "agent", adminUuid }`.
- Admin details → agents: `GET /:uuid/agents?page=`.

### 9.6 Handling 404 on user screens
A user can leave your scope while the page is open (deleted, for example). On **404 `NOT_FOUND`** from any `/users/:uuid/...` API, show "This user no longer exists or isn't managed by you." and go back to the list.

---

## 10. Backend setup (once per environment)

```bash
npx prisma migrate dev     # local; on Railway: npx prisma migrate deploy
npx prisma db seed         # marks the existing super admin as main and gives it every existing admin
```
The seed needs the same `SUPER_ADMIN_*` variables as before. Run it once after the migration, locally and on Railway.
