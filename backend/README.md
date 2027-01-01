# SplitPing backend API

## Local development

Use Node.js 24, npm and local MongoDB on 127.0.0.1:27017. From the repository root, install the root dev dependency (Socket.IO test client) and backend dependencies.

```powershell
npm ci
cd backend
npm ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Set these variables in backend/.env. Keep that file private.

| Variable | Purpose |
|---|---|
| PORT | HTTP and Socket.IO port, default 5000 |
| MONGO_URI | Development database, e.g. mongodb://127.0.0.1:27017/splitping_dev |
| NODE_ENV | development locally. Production uses secure refresh cookies |
| CLIENT_URL | Existing client setting. REST has no cross-origin middleware. Use a same-origin proxy for a browser client |
| JWT_ACCESS_SECRET, JWT_REFRESH_SECRET | Separate random secrets, each at least 32 characters |
| JWT_ACCESS_EXPIRES_IN, JWT_REFRESH_EXPIRES_IN | Defaults 15m and 7d |
| GEMINI_API_KEY | Server-only Google Gemini credential. Without it extraction returns 503 |
| GEMINI_MODEL | Defaults to gemini-3.1-flash-lite. The only other allowed manual selection is gemini-3.5-flash-lite. There is no automatic fallback |
| GEMINI_FREE_TIER_CONFIRMED | Defaults to false. Only set true after verifying the key belongs to a Free Tier project with billing disabled |

### Zero-cost setup

Leave AI disabled if unsure. In Google AI Studio check the specific project's [billing tier](https://ai.google.dev/gemini-api/docs/billing), [standard pricing](https://ai.google.dev/gemini-api/docs/pricing) and [quota](https://ai.google.dev/gemini-api/docs/rate-limits) before setting the flag. Never link billing. Use a dedicated free project. The flag records your confirmation and cannot verify the account remotely. If availability changes, disable the flag and restart. Only standard generateContent is used, without paid tools, caching or grounding. There are no automatic retries, upgrades or model switches. Manual entry continues to work with AI off.

Run from backend.

```powershell
npm run dev
# Or compile and run
npm run build
npm start
```

Run `npm test` from backend with local MongoDB running. The runner starts its own API on a free port, creates a random local splitping_test_ database, supplies temporary JWT credentials and a mocked Gemini provider, runs all *.test.mjs files via Node's test runner and removes only that database in cleanup. No live AI key needed. Avoid running integration files directly against a shared server. For calculations alone run `node --import tsx --test src/tests/split.test.mjs src/tests/dates.test.mjs`.

## HTTP conventions

Origin is http://localhost:5000. GET /health is public and returns `{"status":"ok","service":"SplitPing API"}`. Paths below include /api. Use JSON with Content-Type application/json except raw media. Replace example identifiers G (group), A/B (users) and E (expense) with actual 24-character MongoDB ObjectIds. Dates in database responses are ISO timestamps. Money is numeric INR with up to two decimal places. Positive inputs only. Calculated shares may be zero.

Send `Authorization: Bearer <accessToken>` on all routes except health, signup, login, refresh and logout. Group operations require current membership except creating and joining. Most errors use `{"message":"..."}`. Handle 400 invalid input, 401 missing/expired login, 403 forbidden, 404 missing record, 409 conflict and 500 server failure. Body parser errors can be non-JSON.

### Authentication

| Method and path | Input | Result |
|---|---|---|
| POST /api/auth/signup | name, email, password, optional upiId | 201 {user,accessToken} |
| POST /api/auth/login | email, password | 200 {user,accessToken} |
| POST /api/auth/refresh | refreshToken cookie | 200 {accessToken}, rotates cookie |
| POST /api/auth/logout | refreshToken cookie | 200 {message}, clears cookie |
| GET /api/auth/me | Bearer token | 200 {user} |

User fields are id, name, email and upiId. Signup/login set an HTTP-only refreshToken cookie. Use credentials: "include" on cookie requests. Serialize refresh attempts and replace the access token after success. Login invalidates previous token versions. Reconnect sockets with the new token.

### Groups

| Method and path | Input | Result |
|---|---|---|
| POST /api/groups | {"name":"Trip"} | 201 {group} |
| GET /api/groups | none | 200 {groups} |
| GET /api/groups/:groupId | none | 200 {group} |
| POST /api/groups/join | {"inviteCode":"ABCD1234"} | 200 {group}, 409 already joined |

Example group (selected fields)

```json
{"group":{"_id":"G","name":"Trip","createdBy":"A","inviteCode":"ABCD1234","members":[{"_id":"A","name":"Rahul"},{"_id":"B","name":"Priya"}]}}
```

### Expenses

| Method and path | Input | Result |
|---|---|---|
| POST /api/expenses | groupId, title, amount, paidBy, splitType, splits, optional date | 201 {expense} |
| GET /api/expenses/group/:groupId | none | 200 {expenses}, newest creation first |
| PATCH /api/expenses/:expenseId | title and/or all four financial fields | 200 {expense}, creator only |
| DELETE /api/expenses/:expenseId | none | 200 {message}, creator only |

Create example

```json
{
  "groupId":"G","title":"Dinner","date":"2026-12-30","amount":500,
  "paidBy":[{"user":"A","amount":400},{"user":"B","amount":100}],
  "splitType":"PERCENTAGE",
  "splits":[{"user":"A","percentage":40},{"user":"B","percentage":60}]
}
```

Date uses YYYY-MM-DD at India midnight or defaults to creation time. For EQUAL use `[{"user":"A"},{"user":"B"}]`. For EXACT use `[{"user":"A","amount":200},{"user":"B","amount":300}]`. Each list must be nonempty with unique group members. Paid contributions and exact shares must each total the expense. Percentages must total 100. Extra paise follow input order for equal shares and largest fractional remainder for percentages, with ties in input order.

PATCH accepts `{"title":"Dinner corrected"}`. For financial edits send amount, paidBy, splitType and splits together, without groupId or date. Send IDs from populated user objects. Stored amounts cannot recover original percentages.

Example saved expense (selected fields)

```json
{"expense":{"_id":"E","group":"G","createdBy":"A","title":"Dinner","totalAmount":500,"splitType":"PERCENTAGE",
"paidBy":[{"user":{"_id":"A","name":"Rahul"},"amount":400},{"user":{"_id":"B","name":"Priya"},"amount":100}],
"splits":[{"user":{"_id":"A","name":"Rahul"},"amount":200},{"user":{"_id":"B","name":"Priya"},"amount":300}]}}
```

### Settlements

| Method and path | Input | Result |
|---|---|---|
| POST /api/settlements | {"groupId":"G","toUser":"A","amount":100} | 201 {settlement}, status PENDING |
| PATCH /api/settlements/:settlementId/confirm | {"status":"CONFIRMED"} or {"status":"REJECTED"} | 200 {settlement}, recipient only |
| GET /api/settlements/group/:groupId | none | 200 {settlements}, newest first |
| GET /api/settlements/group/:groupId/balances | none | 200 {netBalances,simplifiedTransactions} |

Settlement fields include _id, group, from, to, amount, status and createdAt. From/to are populated user objects. Partial payments are supported. Pending amounts reserve capacity on creation. Duplicate pending pairs, overlapping writes and processed confirmations may return 409. Refresh before retrying. Only confirmed payments change balances. Expense edits/deletes preserve history. Pending payments are checked against current balances on confirmation.

```json
{"netBalances":{"A":200,"B":-200},"simplifiedTransactions":[{"from":"B","to":"A","amount":200}]}
```

### Personal spending and dashboard

GET /api/personal/analytics accepts period=all (default), today, week, month, year or custom. Calendar periods run through today in Asia/Kolkata, starting Monday for week. Custom dates are inclusive. Use `?period=custom&from=2026-12-01&to=2026-12-31`. Only expense dates affect spending. Missing chart months can be filled with zero. Paid is cash contributed, share is consumption, currentNet is the signed all-time balance including confirmed settlements regardless of the selected period.

```json
{"period":"custom","from":"2026-12-01","to":"2026-12-31","timeZone":"Asia/Kolkata",
"paid":400,"share":200,"currentNet":200,
"groups":[{"groupId":"G","name":"Trip","paid":400,"share":200,"currentNet":200}],
"monthly":[{"month":"2026-12","paid":400,"share":200}]}
```

GET /api/personal/dashboard has no parameters. Owed and receivable are positive magnitudes. Net = receivable minus owed. Negative means pay, positive means receive. Each group's people array follows its simplified payment suggestions. A zero overall net may still have open transfers in different groups. Settlement history includes only records involving the caller.

```json
{"owed":0,"receivable":200,"net":200,"groups":[{"groupId":"G","name":"Trip","net":200,
"people":[{"userId":"B","name":"Priya","net":200}],
"settlements":[{"id":"S","from":"B","fromName":"Priya","to":"A","toName":"Rahul","amount":100,"status":"PENDING","createdAt":"2026-12-30T12:00:00.000Z"}]}]}
```

### Group chat

POST /api/messages/:groupId with `{"content":"Dinner at 8?"}` returns 201 {message}. Trimmed length is 1Ã¢â‚¬â€œ2000. Sender comes from the JWT. GET /api/messages/:groupId?limit=30 returns newest IDs first. Limit 1Ã¢â‚¬â€œ50, default 30. For older messages pass `?limit=30&before=<nextBefore>`. Stop at null. Deduplicate by _id when merging socket events.

```json
{"messages":[{"_id":"M","group":"G","sender":{"_id":"A","name":"Rahul"},"content":"Dinner at 8?","createdAt":"2026-12-30T12:00:00.000Z","updatedAt":"2026-12-30T12:00:00.000Z"}],"nextBefore":null}
```

### Socket.IO

Connect to the HTTP origin using Socket.IO 4. Supply an access token without the Bearer prefix. Handle connect_error for failed authentication. Join each visible group after every reconnect.

```js
const socket = io(origin, { auth: { token: accessToken } });
socket.on("connect", async () => {
  const ack = await socket.timeout(5000).emitWithAck("join_group", groupId);
  if (!ack.success) console.warn(ack.message);
});
// When closing the group, await socket.timeout(5000).emitWithAck("leave_group", groupId)
```

Acknowledgements use `{"success":true,"message":"Group joined successfully"}`, `{"success":true,"message":"Group left successfully"}` or `{"success":false,"message":"Access denied, not a group member"}`. Other errors include invalid ID and missing group. Public clients send mutations over HTTP. Server broadcasts below go to joined sockets, including the sender if joined.

| Event | Payload |
|---|---|
| expense:created, expense:updated | {expense} |
| expense:deleted | {expenseId,groupId} |
| settlement:created, settlement:updated | {settlement} |
| message:created | {message} |

Refetch balances and personal views after financial events. Use REST to recover missed events after disconnection.

### AI drafts

All endpoints are POST, require JWT and membership, and use the group in the path.

| Path | Body | Success |
|---|---|---|
| /api/ai/:groupId/text | {"text":"Rahul paid 500 for dinner yesterday. Split equally among everyone."}, max 4000 characters | 200 draft response |
| /api/ai/:groupId/voice | raw audio/wav or audio/mpeg bytes, max 8 MiB | 200 same response plus transcript |
| /api/ai/:groupId/receipt | raw image/jpeg or image/png bytes, max 5 MiB | 200 partial draft plus items, e.g. [{"name":"Tea","amount":20}] |
| /api/ai/:groupId/confirm | {"confirmed":true,"draft":{...}} | 201 {expense} and expense:created |

Set Content-Type to the exact file MIME type. Send the File/Blob itself as the fetch body, without multipart wrapping. The server checks headers, signatures and size. It sends the media to Gemini in memory and does not persist raw uploads. Voice uses a transcription call followed by the same text extraction as typed input. Only member names accompany the userâ€™s text or transcript for name resolution. Avoid uploading sensitive personal data. Review provider data handling before using real receipts.

Example draft

```json
{"ready":true,"questions":[],"draft":{"title":"Dinner","date":"2026-12-30","amount":500,"paidBy":[{"user":"A","amount":500}],"splitType":"EQUAL","splits":[{"user":"A"},{"user":"B"}]}}
```

1. Show the draft for review. A ready draft is still unsaved. When ready is false, show questions and allow manual correction using the group member picker. Unknown dates or amounts may be null. Receipts always require payer and participant selection. Items and transcript are for review only.
2. On an explicit user action submit confirmed=true and the corrected draft, including the date, to /confirm. Server revalidates membership, title, IDs, contributions and splits. A draft is stateless. Disable the submit button while saving because repeated confirmations can create separate expenses.
3. Handle 413 oversize, 415 unsupported or mismatched media, 422 unclear transcript, 429 quota exhausted (optional Retry-After header and retryAfterSeconds field, wait before manual retry), 502 malformed provider output, 503 missing key or provider failure, 504 timeout (30 seconds per provider call). Offer manual entry on failure.

See [Gemini generateContent](https://ai.google.dev/api/generate-content), [audio](https://ai.google.dev/gemini-api/docs/audio), [images](https://ai.google.dev/gemini-api/docs/image-understanding).
