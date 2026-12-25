const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const pool = require("../db");
const { authenticate } = require("../middleware/auth");

const router = express.Router();

// People can sign up as driver or operator. Nobody can make themselves admin.
const SELF_SIGNUP_ROLES = ["driver", "operator"];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function createToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || "1h",
  });
}

// Never send password_hash back to the client.
function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}

// POST /auth/register
router.post("/register", async (req, res, next) => {
  try {
    const { name, email, password, role = "driver" } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ error: "name, email and password are required" });
    }
    if (!EMAIL_PATTERN.test(email)) {
      return res.status(400).json({ error: "email is not valid" });
    }
    if (typeof password !== "string" || password.length < 8) {
      return res.status(400).json({ error: "password must be at least 8 characters" });
    }
    if (!SELF_SIGNUP_ROLES.includes(role)) {
      return res.status(400).json({ error: `role must be one of ${SELF_SIGNUP_ROLES.join(", ")}` });
    }

    // Hash the password. 10 = how much work the hashing does (slower = safer).
    // We store only the hash, never the real password.
    const passwordHash = await bcrypt.hash(password, 10);

    const result = await pool.query(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [name, email.toLowerCase(), passwordHash, role]
    );

    const user = result.rows[0];
    res.status(201).json({ user: publicUser(user), token: createToken(user) });
  } catch (err) {
    // 23505 = Postgres "unique violation": this email is already registered.
    if (err.code === "23505") {
      return res.status(409).json({ error: "This email is already registered" });
    }
    next(err);
  }
});

// POST /auth/login
router.post("/login", async (req, res, next) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: "email and password are required" });
    }

    const result = await pool.query("SELECT * FROM users WHERE email = $1", [String(email).toLowerCase()]);
    const user = result.rows[0];

    // Same message for "no such email" and "wrong password", so attackers
    // cannot use this endpoint to discover which emails are registered.
    const passwordOk = user && (await bcrypt.compare(String(password), user.password_hash));
    if (!passwordOk) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    res.json({ user: publicUser(user), token: createToken(user) });
  } catch (err) {
    next(err);
  }
});

// GET /auth/me  (protected: needs a valid token)
router.get("/me", authenticate, async (req, res, next) => {
  try {
    const result = await pool.query("SELECT * FROM users WHERE id = $1", [req.user.id]);
    if (result.rows.length === 0) return res.status(404).json({ error: "User not found" });
    res.json(publicUser(result.rows[0]));
  } catch (err) {
    next(err);
  }
});

module.exports = router;
