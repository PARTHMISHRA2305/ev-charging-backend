// One shared connection pool for the whole app.
// A pool keeps several connections open and reuses them, which is much faster
// than opening a new database connection for every request.
require("dotenv").config();
const { Pool } = require("pg");

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

module.exports = pool;
