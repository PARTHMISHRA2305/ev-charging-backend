const express = require("express");
const pool = require("../db");
const { authenticate, requireRole } = require("../middleware/auth");

const router = express.Router();

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const SLOT_STATUSES = ["available", "held", "booked"];

// We store times in UTC (the database default), but people think in Indian time.
// This SQL snippet adds friendly Indian-time text next to the real timestamps.
const SLOT_COLUMNS = `id, charger_id, status, starts_at, ends_at,
  to_char(starts_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') AS starts_at_ist,
  to_char(ends_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') AS ends_at_ist`;

// "2027-02-31" matches the pattern but is not a real date, so check properly.
function isRealDate(text) {
  if (!DATE_PATTERN.test(text)) return false;
  const d = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === text;
}

function toMinutes(hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

// Does this charger exist, and is this user allowed to manage it?
// An operator may manage a charger only if the station it belongs to is theirs.
async function checkChargerAccess(chargerId, user) {
  const result = await pool.query(
    `SELECT c.id, s.owner_id
       FROM chargers c
       JOIN stations s ON s.id = c.station_id
      WHERE c.id = $1`,
    [chargerId]
  );
  if (result.rows.length === 0) return { status: 404, error: "Charger not found" };

  const isOwner = result.rows[0].owner_id === user.id;
  if (!isOwner && user.role !== "admin") {
    return { status: 403, error: "You can only manage slots of chargers in your own stations" };
  }
  return { ok: true };
}

// POST /chargers/:id/slots/generate
// Body: { "date": "2027-03-10", "start_time": "06:00", "end_time": "22:00", "slot_minutes": 45 }
// Creates back-to-back slots for one day (times are Indian time).
router.post("/:id/slots/generate", authenticate, requireRole("operator", "admin"), async (req, res, next) => {
  try {
    const chargerId = Number(req.params.id);
    if (!Number.isInteger(chargerId)) return res.status(400).json({ error: "id must be a number" });

    const { date, start_time, end_time, slot_minutes } = req.body;

    if (!isRealDate(String(date))) {
      return res.status(400).json({ error: "date must be a real date like 2027-03-10" });
    }
    if (!TIME_PATTERN.test(String(start_time)) || !TIME_PATTERN.test(String(end_time))) {
      return res.status(400).json({ error: "start_time and end_time must look like 06:00 (24-hour)" });
    }
    if (!Number.isInteger(slot_minutes) || slot_minutes < 15 || slot_minutes > 240) {
      return res.status(400).json({ error: "slot_minutes must be a whole number from 15 to 240" });
    }

    const windowMinutes = toMinutes(end_time) - toMinutes(start_time);
    if (windowMinutes <= 0) {
      return res.status(400).json({ error: "end_time must be after start_time" });
    }
    // Slots are at least 15 minutes and the window is within one day,
    // so one request can never create more than 95 slots.
    const slotCount = Math.floor(windowMinutes / slot_minutes);
    if (slotCount < 1) {
      return res.status(400).json({ error: "The time window is shorter than one slot" });
    }

    const access = await checkChargerAccess(chargerId, req.user);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    // Do not allow creating slots that have already started.
    const future = await pool.query(
      "SELECT (($1::date + $2::time) AT TIME ZONE 'Asia/Kolkata') > NOW() AS ok",
      [date, start_time]
    );
    if (!future.rows[0].ok) {
      return res.status(400).json({ error: "The start time must be in the future" });
    }

    // ONE SQL statement creates every slot. A single statement is all-or-nothing:
    // if even one slot breaks a rule (like overlapping), none of them are saved.
    // generate_series builds the start times: 06:00, 06:45, 07:30 ...
    const result = await pool.query(
      `INSERT INTO slots (charger_id, starts_at, ends_at)
       SELECT $1::int, t, t + make_interval(mins => $4::int)
         FROM generate_series(
                ($2::date + $3::time) AT TIME ZONE 'Asia/Kolkata',
                (($2::date + $5::time) AT TIME ZONE 'Asia/Kolkata') - make_interval(mins => $4::int),
                make_interval(mins => $4::int)
              ) AS t
       RETURNING ${SLOT_COLUMNS}`,
      [chargerId, date, start_time, slot_minutes, end_time]
    );

    res.status(201).json({ created: result.rowCount, slots: result.rows });
  } catch (err) {
    // 23P01 = Postgres "exclusion violation": the new slots overlap existing ones.
    if (err.code === "23P01") {
      return res.status(409).json({
        error: "Some of these times overlap with existing slots of this charger. No slots were created.",
      });
    }
    next(err);
  }
});

// GET /chargers/:id/slots?date=2027-03-10&status=available   (public)
router.get("/:id/slots", async (req, res, next) => {
  try {
    const chargerId = Number(req.params.id);
    if (!Number.isInteger(chargerId)) return res.status(400).json({ error: "id must be a number" });

    const { date, status } = req.query;
    if (date !== undefined && !isRealDate(String(date))) {
      return res.status(400).json({ error: "date must be a real date like 2027-03-10" });
    }
    if (status !== undefined && !SLOT_STATUSES.includes(status)) {
      return res.status(400).json({ error: `status must be one of ${SLOT_STATUSES.join(", ")}` });
    }

    const charger = await pool.query("SELECT id FROM chargers WHERE id = $1", [chargerId]);
    if (charger.rows.length === 0) return res.status(404).json({ error: "Charger not found" });

    // Build the WHERE part step by step. Values always go in the params list
    // (never glued into the SQL text), so this stays safe from SQL injection.
    const params = [chargerId];
    let where = "charger_id = $1";

    if (date) {
      params.push(date);
      const n = params.length;
      where += ` AND starts_at >= ($${n}::date)::timestamp AT TIME ZONE 'Asia/Kolkata'
                 AND starts_at <  (($${n}::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')`;
    } else {
      where += " AND ends_at > NOW()"; // no date given: show upcoming slots only
    }
    if (status) {
      params.push(status);
      where += ` AND status = $${params.length}`;
    }

    const result = await pool.query(
      `SELECT ${SLOT_COLUMNS} FROM slots WHERE ${where} ORDER BY starts_at LIMIT 200`,
      params
    );
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
});

// DELETE /chargers/:id/slots/:slotId   (owner or admin, only if still available)
router.delete("/:id/slots/:slotId", authenticate, requireRole("operator", "admin"), async (req, res, next) => {
  try {
    const chargerId = Number(req.params.id);
    const slotId = Number(req.params.slotId);
    if (!Number.isInteger(chargerId) || !Number.isInteger(slotId)) {
      return res.status(400).json({ error: "ids must be numbers" });
    }

    const access = await checkChargerAccess(chargerId, req.user);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    // The "AND status = 'available'" is inside the DELETE itself, so checking and
    // deleting happen as one step. (If we checked first and deleted later, someone
    // could book the slot in between.)
    const deleted = await pool.query(
      "DELETE FROM slots WHERE id = $1 AND charger_id = $2 AND status = 'available' RETURNING id",
      [slotId, chargerId]
    );
    if (deleted.rowCount === 1) return res.json({ deleted: slotId });

    const exists = await pool.query("SELECT status FROM slots WHERE id = $1 AND charger_id = $2", [slotId, chargerId]);
    if (exists.rows.length === 0) return res.status(404).json({ error: "Slot not found" });
    res.status(409).json({ error: `Only available slots can be deleted (this one is ${exists.rows[0].status})` });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
