// Tiny ID / OTP generators. No external dependency needed.

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // skip ambiguous chars

function randomChunk(len = 6) {
  let s = '';
  for (let i = 0; i < len; i++) {
    s += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  }
  return s;
}

function tempId() {
  return `TMP-${new Date().getFullYear()}-${randomChunk(6)}`;
}

function barcode() {
  return `PRD-${new Date().getFullYear()}-${randomChunk(6)}`;
}

function otp6() {
  // 6-digit string OTP, padded.
  return String(Math.floor(100000 + Math.random() * 900000));
}

module.exports = { tempId, barcode, otp6 };
