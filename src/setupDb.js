// Run once with: npm run db:setup
// Reads db/schema.sql and creates the tables.
const fs = require("fs");
const path = require("path");
const pool = require("./db");

async function main() {
  const sql = fs.readFileSync(path.join(__dirname, "..", "db", "schema.sql"), "utf8");
  await pool.query(sql);
  console.log("Database tables are ready.");
  await pool.end();
}

main().catch((err) => {
  console.error("Setup failed:", err.message);
  process.exit(1);
});
