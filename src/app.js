const express = require("express");
const authRouter = require("./routes/auth");
const stationsRouter = require("./routes/stations");
const chargersRouter = require("./routes/chargers");
const slotsRouter = require("./routes/slots");

const app = express();

// Lets Express read JSON sent in request bodies (req.body).
app.use(express.json());

app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

app.use("/auth", authRouter);
app.use("/stations", stationsRouter);
app.use("/chargers", chargersRouter);
app.use("/slots", slotsRouter);

// Runs when no route matched.
app.use((req, res) => {
  res.status(404).json({ error: "Route not found" });
});

// Runs when any route throws an error. Keeps the server from crashing
// and avoids leaking internal details to the client.
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: "Something went wrong on the server" });
});

module.exports = app;
