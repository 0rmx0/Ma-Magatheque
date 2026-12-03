import { randomBytes } from "crypto";

export const REGISTRATION_OPEN_KEY = "registrationOpen";

// Bearer API key for /api/mcp, generated from the settings page. Only the
// SHA-256 hash (and the last 4 chars for identification) are stored; the plain
// key is shown exactly once, in the POST response that creates it.
export const MCP_API_KEY_HASH_KEY = "mcpApiKeyHash";
export const MCP_API_KEY_LAST4_KEY = "mcpApiKeyLast4";

// randomBytes is duplicated from lib/oauth.ts so this module stays importable
// by `node --test` (no extensionless relative imports).
export function generateApiKey(): string {
  return `mgtq_${randomBytes(32).toString("hex")}`;
}

// A missing setting means the default. Registration stays open by default so
// existing installs keep the previous behaviour after the migration.
export function parseBoolSetting(
  value: string | null | undefined,
  defaultValue: boolean,
): boolean {
  if (value === null || value === undefined || value === "") return defaultValue;
  return value === "true";
}

export function isRegistrationOpenValue(value: string | null | undefined): boolean {
  return parseBoolSetting(value, true);
}
