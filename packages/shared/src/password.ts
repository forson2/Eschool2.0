/** Same rules as the backend (backend/app/core/security.py), so people see problems before sending. */
export function passwordProblem(password: string): string | null {
  const pw = password ?? "";
  if (pw.length < 8 || pw.length > 128) return "Please choose a password of at least 8 characters.";
  const missing: string[] = [];
  if (!/[A-Z]/.test(pw)) missing.push("an uppercase letter");
  if (!/[0-9]/.test(pw)) missing.push("a number");
  if (!/[^A-Za-z0-9]/.test(pw)) missing.push("a special character (like ! or #)");
  if (!missing.length) return null;
  const last = missing.pop()!;
  return `Your password needs ${missing.length ? missing.join(", ") + " and " : ""}${last}.`;
}

/** Checklist shown under the password box while typing. */
export function passwordChecks(password: string) {
  const pw = password ?? "";
  return [
    { label: "At least 8 characters", ok: pw.length >= 8 },
    { label: "An uppercase letter", ok: /[A-Z]/.test(pw) },
    { label: "A number", ok: /[0-9]/.test(pw) },
    { label: "A special character", ok: /[^A-Za-z0-9]/.test(pw) },
  ];
}
