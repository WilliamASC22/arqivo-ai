
import {
  createHmac,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";

export const SESSION_COOKIE =
  "arqivo_session_v2";

export const SESSION_TTL_SECONDS =
  24 * 60 * 60;

export interface VisitorSession {
  visitorId: string;
  expiresAt: number;
}

export function isValidSessionSecret(
  secret: unknown
): secret is string {
  return (
    typeof secret === "string" &&
    /^[a-f0-9]{64}$/i.test(secret)
  );
}

function sign(
  payload: string,
  secret: string
): string {
  if (!isValidSessionSecret(secret)) {
    throw new Error(
      "Invalid session signing configuration."
    );
  }

  return createHmac(
    "sha256",
    Buffer.from(secret, "hex")
  )
    .update(payload)
    .digest("base64url");
}

export function createSession(
  secret: string,
  now = Math.floor(Date.now() / 1000)
): {
  token: string;
  session: VisitorSession;
} {
  const visitorId = randomUUID();

  const expiresAt =
    now + SESSION_TTL_SECONDS;

  const payload =
    `${visitorId}.${expiresAt}`;

  return {
    token: `${payload}.${sign(payload, secret)}`,

    session: {
      visitorId,
      expiresAt,
    },
  };
}

export function verifySession(
  token: unknown,
  secret: string,
  now = Math.floor(Date.now() / 1000)
): VisitorSession | null {
  if (!isValidSessionSecret(secret)) {
    return null;
  }

  if (
    typeof token !== "string" ||
    token.length > 256
  ) {
    return null;
  }

  const parts = token.split(".");

  if (parts.length !== 3) {
    return null;
  }

  const [
    visitorId,
    expiration,
    signature,
  ] = parts;

  const uuidPattern =
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

  if (!uuidPattern.test(visitorId)) {
    return null;
  }

  if (!/^\d{1,12}$/.test(expiration)) {
    return null;
  }

  if (
    !/^[A-Za-z0-9_-]{43}$/.test(signature)
  ) {
    return null;
  }

  const expiresAt = Number(expiration);

  if (
    !Number.isSafeInteger(expiresAt) ||
    expiresAt <= now ||
    expiresAt > now + SESSION_TTL_SECONDS
  ) {
    return null;
  }

  const expected = sign(
    `${visitorId}.${expiration}`,
    secret
  );

  const actualBytes =
    Buffer.from(signature, "utf8");

  const expectedBytes =
    Buffer.from(expected, "utf8");

  if (
    actualBytes.length !==
    expectedBytes.length
  ) {
    return null;
  }

  if (
    !timingSafeEqual(
      actualBytes,
      expectedBytes
    )
  ) {
    return null;
  }

  return {
    visitorId,
    expiresAt,
  };
}
