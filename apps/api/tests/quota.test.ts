
import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  reserveInference,
  RESERVE_QUOTA_SQL,
  PUBLIC_LIMITS,
} from "../src/security/quota";

function mockDatabase(changes: number) {
  const run = vi.fn().mockResolvedValue({
    success: true,
    meta: {
      changes,
    },
  });

  const bind = vi.fn().mockReturnValue({
    run,
  });

  const prepare = vi.fn().mockReturnValue({
    bind,
  });

  const db = {
    prepare,
  } as unknown as D1Database;

  return {
    db,
    run,
    bind,
    prepare,
  };
}

describe("Public inference quotas", () => {
  const now = Date.parse(
    "2026-12-27T15:00:00.000Z"
  );

  it("accepts a successful quota reservation", async () => {
    const { db } = mockDatabase(1);

    const result = await reserveInference(
      db,
      "visitor-001",
      "request-001",
      now
    );

    expect(result).toEqual({
      allowed: true,
      utcDay: "2026-12-27",
    });
  });

  it("rejects a request when no reservation is inserted", async () => {
    const { db } = mockDatabase(0);

    const result = await reserveInference(
      db,
      "visitor-001",
      "request-001",
      now
    );

    expect(result.allowed).toBe(false);
  });

  it("uses one parameterized SQL statement", async () => {
    const {
      db,
      prepare,
      bind,
      run,
    } = mockDatabase(1);

    await reserveInference(
      db,
      "visitor-001",
      "request-001",
      now
    );

    expect(prepare).toHaveBeenCalledWith(
      RESERVE_QUOTA_SQL
    );

    expect(bind).toHaveBeenCalledWith(
      "request-001",
      "visitor-001",
      "2026-12-27",
      now,
      PUBLIC_LIMITS.globalDailyRequests,
      PUBLIC_LIMITS.visitorDailyRequests,
      now - PUBLIC_LIMITS.cooldownMs
    );

    expect(prepare).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("does not allow inference when the database fails", async () => {
    const { db, run } = mockDatabase(0);

    run.mockRejectedValue(
      new Error("Database unavailable")
    );

    await expect(
      reserveInference(
        db,
        "visitor-001",
        "request-001",
        now
      )
    ).rejects.toThrow(
      "Database unavailable"
    );
  });
});
