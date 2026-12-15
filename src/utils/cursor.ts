import { z } from 'zod';

// Keyset paging: the cursor is the id of the last row on the page, so every page is equally fast,
// however deep. It's opaque to the client.
const encodeCursor = (id: bigint) => Buffer.from(id.toString()).toString('base64url');

const cursorSchema = z
  .string()
  .trim()
  .transform((value) => Buffer.from(value, 'base64url').toString())
  .refine((value) => /^\d{1,19}$/.test(value), 'Cursor is invalid')
  .transform(BigInt);

export const pageQuerySchema = z.object({
  cursor: cursorSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type PageQuery = z.infer<typeof pageQuerySchema>;

// Repositories fetch limit + 1 rows; the extra row only tells whether there is a next page.
export const toPage = <T extends { id: bigint }, R>(rows: T[], limit: number, toItem: (row: T) => R) => {
  const page = rows.slice(0, limit);
  return {
    items: page.map(toItem),
    nextCursor: rows.length > limit ? encodeCursor(page[page.length - 1].id) : null,
  };
};
