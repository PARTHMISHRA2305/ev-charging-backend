# Step 3: Time Slots and Search

## The idea (doctor's appointment book)

A doctor's day is cut into appointment boxes: 10:00-10:30, 10:30-11:00 and so on.
Patients pick a free box. Our chargers work the same way:

- An **operator** tells the system: "Charger 3 is open 06:00 to 22:00 on 10 March, in 45-minute boxes."
- The system creates all those boxes (called **slots**) in one go.
- A **driver** searches: "free chargers in Lucknow on 10 March after 6 PM" and sees matching slots.

Nobody can book yet. Booking is Step 4.

## Upgrade from Step 2

No new packages and no new `.env` lines this time.

1. Unpack the zip into your project (terminal, inside your project folder):
   ```
   tar -xf "$HOME\Downloads\ev-charging-step3.zip" -C ..
   ```
2. Update the database:  `npm run db:setup`
3. Start the server:  `npm run dev`

## New API

| Method | URL | Who | What it does |
|---|---|---|---|
| POST | /chargers/:id/slots/generate | owner operator / admin | Create a day of slots |
| GET | /chargers/:id/slots?date=2027-03-10 | anyone | List a charger's slots |
| DELETE | /chargers/:id/slots/:slotId | owner operator / admin | Delete a slot that is still available |
| GET | /slots/search?city=Lucknow&date=2027-03-10 | anyone | Find free slots in a city |

All times you send and see are **Indian time**. Inside the database they are stored in UTC, which is the professional habit. Every slot in a reply has both: `starts_at` (UTC) and `starts_at_ist` (readable).

## Try it in Thunder Client

First get a token: POST `/auth/login` with Ravi's email and password (tokens last 1 hour).
Then find one of Ravi's charger ids: GET `/stations/1` (use his station id) and read the `chargers` list.

**Test 1: generate slots** (Auth tab, Bearer, Ravi's token)
POST `http://localhost:3000/chargers/CHARGER_ID/slots/generate`
```
{"date":"2027-03-10","start_time":"06:00","end_time":"22:00","slot_minutes":45}
```
Expect 201 and `"created": 21`. (06:00 to 22:00 fits 21 boxes of 45 minutes, the last ends at 21:45.)

**Test 2: overlap is blocked.** Send the exact same request again.
Expect 409 "overlap... No slots were created."

**Test 3: all or nothing.** Send this (it starts inside existing slots and runs past them):
```
{"date":"2027-03-10","start_time":"21:00","end_time":"23:00","slot_minutes":30}
```
Expect 409. Then GET the day's slots and count them: still 21. Not even the free 21:45-23:00 part was saved.

**Test 4: list the slots.** GET `http://localhost:3000/chargers/CHARGER_ID/slots?date=2027-03-10`

**Test 5: search.** GET `http://localhost:3000/slots/search?city=Lucknow&date=2027-03-10&after=18:00`
Try adding `&connector_type=CCS2` and `&min_power_kw=50`.

**Test 6: permissions.** Use Amit's or a driver's token on the generate request -> 403.
Without any token -> 401.

**Test 7: delete.** DELETE `http://localhost:3000/chargers/CHARGER_ID/slots/SLOT_ID` with Ravi's token -> 200.
Do it again -> 404.

## What you learn

| Idea | Plain meaning |
|---|---|
| Time zones | Store in UTC, show in local time. `AT TIME ZONE 'Asia/Kolkata'` converts. |
| Exclusion constraint | A database rule: "two slots of the same charger may never overlap." Even two requests at the same instant cannot break it. |
| Atomic statement | One SQL statement is all-or-nothing, so a half-created day of slots is impossible. |
| JOIN | Connecting tables: slot -> charger -> station, to answer "free chargers in Lucknow". |
| Partial index | An index that only covers rows with `status = 'available'`, which is all the search ever needs. |
| Check-then-act race | In DELETE the "is it still available?" test is inside the same statement, so nobody can book the slot between our check and our delete. |
| Why ids skip numbers | A failed insert still uses up ids from the counter. Gaps in ids are normal and harmless. |

## Exercises

1. In pgAdmin open the `slots` table and compare `starts_at` with the IST text. Work out the offset (5 hours 30 minutes).
2. Try `"date":"2027-02-31"` and `"start_time":"6am"`. Which line of code makes each error message?
3. Generate slots for 10:00-11:30 in 60-minute boxes. How many slots? (Answer: 1. The leftover 30 minutes is too short for a box.)
4. Run in psql: `EXPLAIN ANALYZE SELECT * FROM slots WHERE status='available' AND starts_at > NOW();` Does it mention `idx_slots_available_start`?
5. Add a `GET /stations/:id` improvement that also shows how many available slots each charger has today.

## Next (Step 4): booking

Pick a slot, hold it for 10 minutes, and make sure two people can never take the same one at the same moment. This is the first real concurrency problem.
