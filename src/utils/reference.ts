import { randomInt } from 'node:crypto';

// No look-alike characters (0/O, 1/I), so a reference is easy to read out.
const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const IST_DATE = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

// e.g. TXN20261214A7K9Q2XM: prefix, IST date and 8 random characters.
export const createReferenceNo = (prefix: string) => {
  let random = '';
  for (let i = 0; i < 8; i++) {
    random += CHARS[randomInt(CHARS.length)];
  }
  return `${prefix}${IST_DATE.format(new Date()).replace(/-/g, '')}${random}`;
};
