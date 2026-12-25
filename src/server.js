require("dotenv").config();

// Stop immediately with a clear message if the secret is missing,
// instead of failing later with a confusing error.
if (!process.env.JWT_SECRET) {
  console.error("JWT_SECRET is missing. Add it to your .env file (see .env.example).");
  process.exit(1);
}

const app = require("./app");

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
