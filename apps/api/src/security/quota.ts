
export const PUBLIC_LIMITS = {
  globalDailyRequests: 10,
  visitorDailyRequests: 3,
  cooldownMs: 60_000,
  maxOutputTokens: 512,
} as const;

export interface QuotaReservation {
  allowed: boolean;
  utcDay: string;
}

export const RESERVE_QUOTA_SQL = `
  INSERT INTO inference_reservations (
    request_id,
    visitor_id,
    utc_day,
    created_at
  )

  SELECT ?1, ?2, ?3, ?4

  WHERE (
    SELECT COUNT(*)
    FROM inference_reservations
    WHERE utc_day = ?3
  ) < ?5

  AND (
    SELECT COUNT(*)
    FROM inference_reservations
    WHERE utc_day = ?3
      AND visitor_id = ?2
  ) < ?6

  AND NOT EXISTS (
    SELECT 1
    FROM inference_reservations
    WHERE visitor_id = ?2
      AND created_at > ?7
  );
`;

export async function reserveInference(
  db: D1Database,
  visitorId: string,
  requestId: string,
  now: number = Date.now()
): Promise<QuotaReservation> {

  if (!visitorId.trim() || !requestId.trim()) {
    throw new Error(
      "A verified visitor ID and request ID are required."
    );
  }

  const utcDay = new Date(now)
    .toISOString()
    .slice(0, 10);

  const result = await db
    .prepare(RESERVE_QUOTA_SQL)
    .bind(
      requestId,
      visitorId,
      utcDay,
      now,
      PUBLIC_LIMITS.globalDailyRequests,
      PUBLIC_LIMITS.visitorDailyRequests,
      now - PUBLIC_LIMITS.cooldownMs
    )
    .run();

  if (!result.success) {
    throw new Error(
      "Unable to reserve inference quota."
    );
  }

  const changes = result.meta.changes;

  if (changes !== 0 && changes !== 1) {
    throw new Error(
      "Unexpected quota reservation result."
    );
  }

  return {
    allowed: changes === 1,
    utcDay,
  };
}
