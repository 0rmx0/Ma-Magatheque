export const REGISTRATION_OPEN_KEY = "registrationOpen";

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
