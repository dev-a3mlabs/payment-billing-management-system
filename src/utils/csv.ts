// Quotes every cell, and stops spreadsheet apps from running text that starts like a formula.
export const csvCell = (value: string | number | boolean | Date | null | undefined) => {
  if (value === null || value === undefined) return '""';
  const text = value instanceof Date ? value.toISOString() : String(value);
  const safe = typeof value === 'string' && /^[=+\-@\t\r]/.test(value) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
};

export const csvLine = (cells: Parameters<typeof csvCell>[0][]) => cells.map(csvCell).join(',') + '\r\n';
