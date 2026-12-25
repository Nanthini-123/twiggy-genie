import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../.env") });
dotenv.config({ path: path.resolve(__dirname, "../.env") });

function splitList(val, fallback) {
  return String(val || fallback)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export const config = {
  nodeEnv: process.env.NODE_ENV || "development",
  port: Number(process.env.PORT || 3001),
  databaseUrl:
    process.env.DATABASE_URL || "postgresql://localhost:5432/twiggy_genie",
  jwtSecret:
    process.env.JWT_SECRET || "dev-only-jwt-secret-change-in-production",
  confirmationHmacSecret:
    process.env.CONFIRMATION_HMAC_SECRET ||
    "dev-only-confirmation-hmac-change-in-production",
  jwtExpiresInSeconds: Number(process.env.JWT_EXPIRES_IN_SECONDS || 604800),
  corsOrigins: splitList(
    process.env.CORS_ORIGINS,
    "http://localhost:5173,http://127.0.0.1:5173"
  ),
  mcpAllowedOrigins: splitList(
    process.env.MCP_ALLOWED_ORIGINS,
    "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3001,http://127.0.0.1:3001"
  ),
  confirmationTtlSeconds: Number(process.env.CONFIRMATION_TTL_SECONDS || 300),
  reconfirmThresholdInr: Number(process.env.RECONFIRM_THRESHOLD_INR || 2000),
  sseStepIntervalMs: Number(process.env.SSE_STEP_INTERVAL_MS || 15000),
  dataDir: path.resolve(__dirname, "../..", process.env.DATA_DIR || "./data"),
  geminiApiKey: process.env.GEMINI_API_KEY || "",
  geminiModel: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite",
  enableLiveWeather: String(process.env.ENABLE_LIVE_WEATHER || "true") === "true",
  openWeatherApiKey: process.env.OPENWEATHER_API_KEY || "",
};
