const express = require("express");
const pool = require("../db");

const router = express.Router();

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const CONNECTORS = ["CCS2", "CHAdeMO", "Type2", "GBT"];

function isRealDate(text) {
  if (!DATE_PATTERN.test(text)) return false;
  const d = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === text;
}

// GET /slots/search?city=Lucknow&date=2027-03-10&after=18:00&connector_type=CCS2&min_power_kw=50
// "Which chargers are free in my city on this day?"  (public)
router.get("/search", async (req, res, next) => {
  try {
    const { city, date, after = "00:00", connector_type, min_power_kw } = req.query;

    if (!city) return res.status(400).json({ error: "city is required" });
    if (!isRealDate(String(date))) {
      return res.status(400).json({ error: "date is required, like 2027-03-10" });
    }
    if (!TIME_PATTERN.test(String(after))) {
      return res.status(400).json({ error: "after must look like 18:00 (24-hour)" });
    }
    if (connector_type !== undefined && !CONNECTORS.includes(connector_type)) {
      return res.status(400).json({ error: `connector_type must be one of ${CONNECTORS.join(", ")}` });
    }
    if (min_power_kw !== undefined && !(Number(min_power_kw) > 0)) {
      return res.status(400).json({ error: "min_power_kw must be a number greater than 0" });
    }

    const params = [city, date, after];
    let extra = "";
    if (connector_type) {
      params.push(connector_type);
      extra += ` AND c.connector_type = $${params.length}`;
    }
    if (min_power_kw) {
      params.push(Number(min_power_kw));
      extra += ` AND c.power_kw >= $${params.length}`;
    }

    // JOIN = connect rows of different tables:
    //   slots -> their charger -> that charger's station.
    const result = await pool.query(
      `SELECT sl.id AS slot_id,
              to_char(sl.starts_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') AS starts_at_ist,
              to_char(sl.ends_at   AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') AS ends_at_ist,
              c.id AS charger_id, c.connector_type, c.power_kw,
              s.id AS station_id, s.name AS station_name, s.address
         FROM slots sl
         JOIN chargers c ON c.id = sl.charger_id
         JOIN stations s ON s.id = c.station_id
        WHERE s.city ILIKE $1
          AND sl.status = 'available'
          AND c.status = 'available'
          AND sl.starts_at > NOW()
          AND sl.starts_at >= ($2::date + $3::time) AT TIME ZONE 'Asia/Kolkata'
          AND sl.starts_at <  ($2::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata'
          ${extra}
        ORDER BY sl.starts_at, c.power_kw DESC
        LIMIT 50`,
      params
    );
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
