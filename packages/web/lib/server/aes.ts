import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/** AES-256-GCM output, base64. scripts/rewrap-credentials.mjs reads the same format. */
export interface Sealed {
  nonce: string;
  ciphertext: string;
  tag: string;
}

const ALGORITHM = "aes-256-gcm";

export function seal(key: Buffer, plaintext: Buffer, aad: string): Sealed {
  const nonce = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, key, nonce);
  cipher.setAAD(Buffer.from(aad, "utf8"));
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return {
    nonce: nonce.toString("base64"),
    ciphertext: ciphertext.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
  };
}

/** Throws when the key, the ciphertext or the additional data does not match. */
export function open(key: Buffer, { nonce, ciphertext, tag }: Sealed, aad: string): Buffer {
  const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(nonce, "base64"));
  decipher.setAAD(Buffer.from(aad, "utf8"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64")), decipher.final()]);
}
