# SplitPing

![Node.js](https://img.shields.io/badge/Node.js-339933?style=flat-square&logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Express.js](https://img.shields.io/badge/Express.js-000000?style=flat-square&logo=express&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-47A248?style=flat-square&logo=mongodb&logoColor=white)
![JWT](https://img.shields.io/badge/JWT-000000?style=flat-square&logo=jsonwebtokens&logoColor=white)

Real-time group expense splitter with multi-payer splits, **Min-Cash-Flow** debt simplification, and **2-step UPI settlement confirmation**.

> **Project Status:** Core REST API complete (Auth, Groups, Expenses, Settlements & Balances). Real-time Socket.io updates and frontend web app in progress.

---

## Architecture Flow

```text
Client (REST API)
   │
   ▼
Routes (/api/auth, /api/groups, /api/expenses, /api/settlements)
   │
   ▼
Auth Middleware (JWT + tokenVersion)
   │
   ▼
Controllers
   │
   ├──► splitEngine.ts (roundToTwo, equal splits, net balances, Min-Cash-Flow)
   └──► MongoDB / Mongoose (User, Group, Expense, Settlement)
```

---

## Key Features & Design Decisions

- **Single-session token invalidation:** Tracks `tokenVersion` in MongoDB so logging in, refreshing, or logging out invalidates previous tokens. Pairs a short-lived `15m` access token with a `7d` `httpOnly` refresh token cookie.
- **Group member access control:** Protected group, expense, settlement, and balance endpoints verify membership and return `403` for non-members.
- **Floating-point safe math:** Centralizes money calculations in `splitEngine.ts` using `roundToTwo` (`Number.EPSILON`) and paise-level remainder distribution for equal splits so shares always sum cleanly to the total.
- **2-step UPI settlement workflow:** Settlements start as `PENDING` when initiated by the payer and only affect net balances after the recipient marks them `CONFIRMED` (or `REJECTED`).
- **Min-Cash-Flow greedy algorithm ($O(N \log N)$):** Sorts debtors and creditors by amount and greedily matches the largest balances to minimize the number of transactions needed to settle a group.

---

## Folder Structure

```text
backend/src/
├── app/
│   └── app.ts
├── config/
│   ├── config.ts
│   └── db.ts
├── controllers/
│   ├── auth.controller.ts
│   ├── expense.controller.ts
│   ├── group.controller.ts
│   └── settlement.controller.ts
├── middlewares/
│   └── auth.middleware.ts
├── models/
│   ├── expense.model.ts
│   ├── group.model.ts
│   ├── settlement.model.ts
│   └── user.model.ts
├── routes/
│   ├── auth.routes.ts
│   ├── expense.routes.ts
│   ├── group.routes.ts
│   └── settlement.routes.ts
├── utils/
│   ├── splitEngine.ts
│   └── token.ts
└── server.ts
```

---

## API Endpoints

### Auth (`/api/auth`)

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/auth/signup` | Public | Register a new user and issue access & refresh tokens |
| `POST` | `/api/auth/login` | Public | Authenticate user, increment `tokenVersion`, and issue new tokens |
| `POST` | `/api/auth/refresh` | Cookie | Rotate `httpOnly` refresh token and issue a new access token |
| `POST` | `/api/auth/logout` | Cookie | Clear refresh token, increment `tokenVersion`, and clear cookie |
| `GET` | `/api/auth/me` | Required | Return the authenticated user's profile |

### Groups (`/api/groups`)

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/groups` | Required | Create a new group with a unique invite code |
| `GET` | `/api/groups` | Required | List all groups the authenticated user belongs to |
| `POST` | `/api/groups/join` | Required | Join a group using an invite code |
| `GET` | `/api/groups/:groupId` | Required | Fetch details for a specific group (members only) |

### Expenses (`/api/expenses`)

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/expenses` | Required | Add an expense (`EQUAL`, `EXACT`, or `PERCENTAGE`) with multi-payer support |
| `GET` | `/api/expenses/group/:groupId` | Required | List all expenses in a group (members only) |
| `DELETE` | `/api/expenses/:expenseId` | Required | Delete an expense from a group (members only) |

### Settlements & Balances (`/api/settlements`)

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/settlements` | Required | Record a new `PENDING` UPI settlement payment |
| `PATCH` | `/api/settlements/:settlementId/confirm` | Required | Recipient marks a pending settlement as `CONFIRMED` or `REJECTED` |
| `GET` | `/api/settlements/group/:groupId` | Required | List all settlements in a group (members only) |
| `GET` | `/api/settlements/group/:groupId/balances` | Required | Calculate net balances and simplified Min-Cash-Flow transactions |

> A health check endpoint is also available at `GET /health`.

---

## Environment Variables

| Variable | Required | Description |
| --- | --- | --- |
| `PORT` | No | Port the Express server listens on (defaults to `5000`) |
| `MONGO_URI` | Yes | MongoDB connection string |
| `JWT_ACCESS_SECRET` | Yes | Secret key used to sign and verify access JWTs |
| `JWT_REFRESH_SECRET` | Yes | Secret key used to sign and verify refresh JWTs |

Additional optional variables (`CLIENT_URL`, `JWT_ACCESS_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN`, `NODE_ENV`) are included in `backend/.env.example`.

---

## Local Setup

```bash
git clone https://github.com/mitesh6112004/splitping.git
cd splitping/backend
npm install
cp .env.example .env
npm run dev
```

---

## Roadmap

- [x] JWT authentication with `tokenVersion` single-session invalidation
- [x] Group creation, invite codes, and member-only access control
- [x] Multi-payer expense tracking (`EQUAL`, `EXACT`, `PERCENTAGE` splits)
- [x] Floating-point safe `splitEngine.ts` with paise-level remainder distribution
- [x] 2-step UPI settlement workflow (`PENDING` → `CONFIRMED` / `REJECTED`)
- [x] Min-Cash-Flow debt simplification endpoint
- [ ] Real-time group updates via Socket.io
- [ ] React frontend web app
- [ ] AI voice and receipt parsing for expense entry