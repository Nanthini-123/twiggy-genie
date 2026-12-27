import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cors from "cors";
import express from "express";
import { config } from "./config.js";
import { handleMcpRequest } from "./mcp.js";
import { apiRouter } from "./routes.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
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

const distDir = path.resolve(__dirname, "../../frontend/dist");
if (fs.existsSync(path.join(distDir, "index.html"))) {
  app.use(express.static(distDir));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api") || req.path.startsWith("/mcp") || req.path === "/health") {
      return next();
    }
    return res.sendFile(path.join(distDir, "index.html"));
  });
}

app.listen(config.port, "0.0.0.0", () => {
  console.log(`Twiggy Genie Node API listening on http://127.0.0.1:${config.port}`);
  console.log(`Remote Streamable HTTP MCP endpoint: http://127.0.0.1:${config.port}/mcp`);
});
