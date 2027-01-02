# SplitPing web

Use Node 24. Run npm ci once in the repository root, then in backend and frontend. Configure backend/.env as described in ../backend/README.md and start MongoDB. Keep all secrets on the server.

1. Run npm run dev in backend.
2. Run npm run dev in frontend. Open the URL Vite prints (usually http://localhost:5173).
3. Create a group and copy its invite code from Group settings. Open a private browser window for a second account. Use Join there. Accounts in the same browser profile share a refresh cookie.
4. Use Add expense to create a bill. Select a saved expense for details. Balances lets the debtor record payments, then the recipient can confirm them. Click your name to view analytics.

Vite proxies /api and /socket.io to http://localhost:5000. Set API_TARGET in the frontend terminal if your local backend port differs. For production, serve dist with SPA fallback and proxy those same paths (including WebSocket upgrades) on the same origin. Use HTTPS for recording and secure cookies.

Only invite-based group membership is supported. No group administration edits, profile editing or password changes are available in the current server routes. Group list and inactive previews refresh periodically. The current group receives live events.

## Verification

- npm run build runs strict TypeScript checks and creates dist.
- Install the Playwright browser once with npx playwright install chromium or supply CHROME_PATH with a compatible local browser executable.
- npm test runs Playwright against a fresh local MongoDB database and a separate backend with the existing Gemini mock. MongoDB must be on 127.0.0.1:27017 and ports 5198 and 5199 must be available. The runner removes its generated database after the suite.
- The frontend never needs a Gemini key. Live AI input is sent via the backend only after requesting a preview. Live recognition quality depends on the configured provider. Check the resulting draft and press Confirm expense only once.
