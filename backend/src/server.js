import cors from "cors";
import express from "express";
import { config } from "./config.js";
import { handleMcpRequest } from "./mcp.js";
import { apiRouter } from "./routes.js";

const app = express();

app.use(
  cors({
    origin: config.corsOrigins,
    credentials: true,
  })
);
app.use(express.json({ limit: "2mb" }));

app.get("/health", (_req, res) => {
  res.json({ status: "ok", service: "twiggy-genie-node", version: "1.0.0" });
});

app.use("/api", apiRouter);
app.post("/mcp", handleMcpRequest);

app.listen(config.port, "0.0.0.0", () => {
  console.log(`Twiggy Genie Node API listening on http://127.0.0.1:${config.port}`);
  console.log(`Remote Streamable HTTP MCP endpoint: http://127.0.0.1:${config.port}/mcp`);
});
