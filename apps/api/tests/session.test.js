
import {
  describe,
  expect,
  it,
  vi,
  afterEach,
} from "vitest";

import {
  createSession,
  verifySession,
  SESSION_TTL_SECONDS,
} from "../../web/lib/session.server";

import {
  verifyTurnstile,
} from "../../web/lib/turnstile.server";

const SECRET = "a".repeat(64);
const OTHER_SECRET = "b".repeat(64);

const NOW = 1800000000;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Anonymous session security", () => {
  it("creates and verifies a signed session", () => {
    const { token, session } =
      createSession(SECRET, NOW);

    expect(
      verifySession(token, SECRET, NOW)
    ).toEqual(session);
  });

  it("rejects a modified visitor identifier", () => {
    const { token } =
      createSession(SECRET, NOW);

    const parts = token.split(".");

    parts[0] =
      "550e8400-e29b-41d4-a716-446655440000";

    expect(
      verifySession(
        parts.join("."),
        SECRET,
        NOW
      )
    ).toBeNull();
  });

  it("rejects a modified expiration timestamp", () => {
    const { token } =
      createSession(SECRET, NOW);

    const parts = token.split(".");

    parts[1] = String(
      Number(parts[1]) - 100
    );

    expect(
      verifySession(
        parts.join("."),
        SECRET,
        NOW
      )
    ).toBeNull();
  });

  it("rejects expired sessions", () => {
    const { token } =
      createSession(SECRET, NOW);

    expect(
      verifySession(
        token,
        SECRET,
        NOW + SESSION_TTL_SECONDS
      )
    ).toBeNull();
  });

  it("rejects an incorrect signing secret", () => {
    const { token } =
      createSession(SECRET, NOW);

    expect(
      verifySession(
        token,
        OTHER_SECRET,
        NOW
      )
    ).toBeNull();
  });

  it("rejects malformed session tokens", () => {
    expect(
      verifySession(
        "invalid-token",
        SECRET,
        NOW
      )
    ).toBeNull();
  });
});

describe("Turnstile verification", () => {
  function mockVerification(data) {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify(data),
          {
            status: 200,
            headers: {
              "Content-Type":
                "application/json",
            },
          }
        )
      )
    );
  }

  it("accepts a valid challenge", async () => {
    mockVerification({
      success: true,
      hostname: "localhost",
      action: "arqivo_session",
    });

    const result = await verifyTurnstile(
      "test-token",
      "test-secret",
      "localhost"
    );

    expect(result.verified).toBe(true);
  });

  it("rejects an incorrect hostname", async () => {
    mockVerification({
      success: true,
      hostname: "example.com",
      action: "arqivo_session",
    });

    const result = await verifyTurnstile(
      "test-token",
      "test-secret",
      "localhost"
    );

    expect(result.verified).toBe(false);
  });

  it("rejects an incorrect action", async () => {
    mockVerification({
      success: true,
      hostname: "localhost",
      action: "different_action",
    });

    const result = await verifyTurnstile(
      "test-token",
      "test-secret",
      "localhost"
    );

    expect(result.verified).toBe(false);
  });

  it("rejects failed verification", async () => {
    mockVerification({
      success: false,
    });

    const result = await verifyTurnstile(
      "test-token",
      "test-secret",
      "localhost"
    );

    expect(result.verified).toBe(false);
  });
});
