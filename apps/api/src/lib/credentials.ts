import { argon2, createHash, randomBytes, timingSafeEqual } from "node:crypto";

// OWASP's argon2id baseline. Each hash stores its own parameters, so raising these needs no migration.
const ARGON2 = { memory: 19_456, passes: 2, parallelism: 1, tagLength: 32 };
const SALT_BYTES = 16;
const PHC =
  /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]{22,})\$([A-Za-z0-9+/]{43,})$/;

function deriveKey(password: string, salt: Buffer, params: typeof ARGON2): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    argon2("argon2id", { message: password, nonce: salt, ...params }, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });
}

function toUnpaddedBase64(bytes: Buffer): string {
  return bytes.toString("base64").replace(/=+$/, "");
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const key = await deriveKey(password, salt, ARGON2);
  const { memory, passes, parallelism } = ARGON2;

  return `$argon2id$v=19$m=${memory},t=${passes},p=${parallelism}$${toUnpaddedBase64(salt)}$${toUnpaddedBase64(key)}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [, memory, passes, parallelism, salt, key] = PHC.exec(stored) ?? [];

  if (!salt || !key) {
    return false;
  }

  const expected = Buffer.from(key, "base64");
  const actual = await deriveKey(password, Buffer.from(salt, "base64"), {
    memory: Number(memory),
    passes: Number(passes),
    parallelism: Number(parallelism),
    tagLength: expected.length,
  });

  return timingSafeEqual(actual, expected);
}

export function generateToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function isSameToken(presented: string, expected: string): boolean {
  return timingSafeEqual(
    Buffer.from(hashToken(presented), "hex"),
    Buffer.from(hashToken(expected), "hex"),
  );
}
