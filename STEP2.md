# Step 2: Users, Login and Permissions

## What we added

- A `users` table. Passwords are stored as hashes, never as plain text.
- `POST /auth/register`, `POST /auth/login`, `GET /auth/me`
- Login gives you a **token (JWT)**. You show it on later requests to prove who you are.
- Only **operators and admins** can create stations.
- An operator can add chargers **only to their own stations**.
- Anyone can still read stations (GET stays public).

## Upgrade from Step 1 (do these once)

1. Copy all files from this zip's `ev-charging` folder into your project folder (choose Replace).
   Your `.env`, `node_modules` and `.git` are not in the zip, so they stay safe.
2. Install the 2 new packages:  `npm install`
3. Open your `.env` and ADD these two lines at the bottom:

   ```
   JWT_SECRET=type-any-long-random-text-here-123456789
   JWT_EXPIRES_IN=1h
   ```
4. Update the tables:  `npm run db:setup`
5. Start:  `npm run dev`

## Try it in Thunder Client

1. **Register an operator**: POST `/auth/register`
   `{"name":"Ravi","email":"ravi@test.com","password":"password123","role":"operator"}`
   Copy the `token` from the reply.
2. **Try creating a station with no token**: POST `/stations` -> you get 401.
3. **Now with the token**: in Thunder Client open the **Auth** tab, choose **Bearer**, paste the token.
   POST `/stations` `{"name":"Gomti Nagar Hub","city":"Lucknow"}` -> 201, and it shows `owner_id`.
4. **Register a driver** (leave out `role`) and try POST `/stations` with the driver's token -> 403.
5. **Register a second operator** and try adding a charger to the first operator's station -> 403.
6. Login with a wrong password -> 401. Login with a non-existent email -> the same 401 message.

## What you learn

| Idea | Plain meaning |
|---|---|
| Hashing (bcrypt) | Turn a password into scrambled text that cannot be turned back. At login we scramble the typed password again and compare. |
| JWT | A signed ticket. The server gives it at login and checks the signature on each request, so it does not need to remember you. |
| Authentication | "Who are you?" -> `authenticate` middleware (401 if unknown) |
| Authorization | "Are you allowed?" -> `requireRole` and the owner check (403 if not) |
| Middleware | A guard standing before a route. It checks something, then lets the request through or stops it. |
| 401 vs 403 | 401 = I don't know who you are. 403 = I know who you are, but you can't do this. |
| Unique constraint | The database itself refuses two users with the same email (we turn that into a 409 reply). |

## Exercises

1. Copy your token to https://jwt.io and look inside. Find your user id and role. Notice that anyone can READ a token, which is why we never put passwords in it.
2. Edit one letter of your token and send a request. What happens, and why?
3. Set `JWT_EXPIRES_IN=10s`, restart, log in, wait 10 seconds, and call `/auth/me`.
4. Add `PATCH /auth/me` so a user can change their name.
5. Look at the `users` table in pgAdmin. Find the `password_hash` column.

## Known limits (we fix these later)

- Stations created in Step 1 have no owner, so only an admin can add chargers to them.
  (Admin accounts are made directly in the database for now; we add a tool later.)
- Login has no brute-force protection yet. We add rate limiting with Redis in a later step.
- The token lasts 1 hour and there is no refresh token yet.
