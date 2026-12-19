const express = require("express");
const pool = require("../db");

const router = express.Router();

const CONNECTORS = ["CCS2", "CHAdeMO", "Type2", "GBT"];

// POST /stations  -> create a station
router.post("/", async (req, res, next) => {
  try {
    const { name, city, address } = req.body;
    if (!name || !city) {
      return res.status(400).json({ error: "name and city are required" });
    }
    // $1, $2, $3 are placeholders. NEVER build SQL by joining strings:
    // that allows SQL injection. Placeholders keep user input as data only.
    const result = await pool.query(
      "INSERT INTO stations (name, city, address) VALUES ($1, $2, $3) RETURNING *",
      [name, city, address || null]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

// GET /stations?city=Lucknow  -> list stations, optional city filter
router.get("/", async (req, res, next) => {
  try {
    const { city } = req.query;
    const result = city
      ? await pool.query("SELECT * FROM stations WHERE city ILIKE $1 ORDER BY id", [city])
      : await pool.query("SELECT * FROM stations ORDER BY id");
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
});

// GET /stations/:id  -> one station with its chargers
router.get("/:id", async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: "id must be a number" });

    const station = await pool.query("SELECT * FROM stations WHERE id = $1", [id]);
    if (station.rows.length === 0) return res.status(404).json({ error: "Station not found" });

    const chargers = await pool.query(
      "SELECT * FROM chargers WHERE station_id = $1 ORDER BY id",
      [id]
    );
    res.json({ ...station.rows[0], chargers: chargers.rows });
  } catch (err) {
    next(err);
  }
});

// POST /stations/:id/chargers  -> add a charger to a station
router.post("/:id/chargers", async (req, res, next) => {
  try {
    const stationId = Number(req.params.id);
    if (!Number.isInteger(stationId)) return res.status(400).json({ error: "id must be a number" });

    const { connector_type, power_kw } = req.body;
    if (!CONNECTORS.includes(connector_type)) {
      return res.status(400).json({ error: `connector_type must be one of ${CONNECTORS.join(", ")}` });
    }
    if (typeof power_kw !== "number" || power_kw <= 0) {
      return res.status(400).json({ error: "power_kw must be a number greater than 0" });
    }

    const station = await pool.query("SELECT id FROM stations WHERE id = $1", [stationId]);
    if (station.rows.length === 0) return res.status(404).json({ error: "Station not found" });

    const result = await pool.query(
      "INSERT INTO chargers (station_id, connector_type, power_kw) VALUES ($1, $2, $3) RETURNING *",
      [stationId, connector_type, power_kw]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
