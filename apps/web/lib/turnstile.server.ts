
export const TURNSTILE_ACTION =
  "arqivo_session";

export interface VerificationResult {
  verified: boolean;
}

export async function verifyTurnstile(
  token: string,
  secret: string,
  expectedHostname: string
): Promise<VerificationResult> {
  if (
    !secret ||
    !expectedHostname ||
    !token ||
    token.length > 2048
  ) {
    return {
      verified: false,
    };
  }

  const form = new URLSearchParams({
    secret,
    response: token,
  });

  const response = await fetch(
    "https://challenges.cloudflare.com/turnstile/v0/siteverify",
    {
      method: "POST",
      headers: {
        "Content-Type":
          "application/x-www-form-urlencoded",
      },
      body: form.toString(),
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    }
  );

  if (!response.ok) {
    throw new Error(
      "Verification service unavailable."
    );
  }

  const data = await response.json();

  return {
    verified:
      data.success === true &&
      data.hostname === expectedHostname &&
      data.action === TURNSTILE_ACTION,
  };
}
