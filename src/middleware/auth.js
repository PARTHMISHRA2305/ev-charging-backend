const jwt = require("jsonwebtoken");

// Middleware 1: "Is this person logged in?"
// The client sends the token in a header:  Authorization: Bearer <token>
// If the token is valid we attach the user info to req.user and continue.
function authenticate(req, res, next) {
  const header = req.headers.authorization || "";
  const [scheme, token] = header.split(" ");

  if (scheme !== "Bearer" || !token) {
    return res.status(401).json({ error: "Login required. Send header: Authorization: Bearer <token>" });
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    req.user = { id: Number(payload.sub), role: payload.role };
    next();
  } catch (err) {
    // Token is fake, edited, or expired.
    return res.status(401).json({ error: "Invalid or expired token" });
  }
}

// Middleware 2: "Is this person allowed to do this?"
// Usage: requireRole("operator", "admin")
// 401 = we don't know who you are.  403 = we know you, but you are not allowed.
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: "You are not allowed to do this" });
    }
    next();
  };
}

module.exports = { authenticate, requireRole };
