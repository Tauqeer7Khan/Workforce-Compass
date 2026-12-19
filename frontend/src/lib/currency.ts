/** Format INR amounts using Indian numbering (Cr / L / plain grouping) with "Rs" prefix. */
export function formatInr(amount: number): string {
  if (!Number.isFinite(amount)) return "Rs 0";
  const sign = amount < 0 ? "-" : "";
  const abs = Math.abs(amount);

  if (abs >= 1e7) {
    return `${sign}Rs ${(abs / 1e7).toFixed(2)} Cr`;
  }
  if (abs >= 1e5) {
    return `${sign}Rs ${(abs / 1e5).toFixed(1)} L`;
  }
  return `${sign}Rs ${Math.round(abs).toLocaleString("en-IN")}`;
}
