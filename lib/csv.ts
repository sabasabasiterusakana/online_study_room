export function csvCell(value: unknown) {
  const text = String(value ?? "");
  const safeText = /^[\s\u0000-\u001f\uFEFF]*[=+\-@]/u.test(text) ? `'${text}` : text;
  return `"${safeText.replaceAll('"', '""')}"`;
}
