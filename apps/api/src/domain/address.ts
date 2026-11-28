/**
 * The street without the house number: enough for a team to choose a task nearby, not enough to
 * identify the person ("Revoluční 56, 794 01 Krnov" → "Revoluční, Krnov").
 */
export const streetOf = (address: string): string => {
  const parts = address.split(",").map((p) => p.trim()).filter(Boolean);
  const street = (parts[0] ?? "").replace(/(\s+\d+[a-z]?(\/\d+[a-z]?)?)+$/i, "").trim();
  const town = parts.length > 1 ? parts[parts.length - 1]!.replace(/^\d{3}\s?\d{2}\s+/, "").trim() : "";
  return [street, town].filter(Boolean).join(", ");
};
