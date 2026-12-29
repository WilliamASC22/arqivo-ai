import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  handleRequest,
} from "../src/index";

import {
  PRODUCTIVITY_MODELS,
  validateImage,
  validateWav,
  validateWorkflow,
} from "../src/services/productivity";

import {
  parseCsv,
  analyzeCsv,
  analyticsSummary,
} from "../../web/lib/analytics";

const visitor =
  "550e8400-e29b-41d4-a716-446655440000";

/* ========================================
   MOCK INFRASTRUCTURE
   ======================================== */

function setup(changes = 1) {
  const run = vi
    .fn<
      (
        model: string,
        input: Record<string, unknown>
      ) => Promise<unknown>
    >()
    .mockResolvedValue({
      response:
        "Example generated response.",
    });

  const dbRun = vi
    .fn()
    .mockResolvedValue({
      success: true,

      meta: {
        changes,
      },
    });

  const bind = vi
    .fn<
      (...args: unknown[]) => unknown
    >()
    .mockReturnValue({
      run: dbRun,
    });

  const prepare = vi
    .fn<
      (sql: string) => unknown
    >()
    .mockReturnValue({
      bind,
    });

  const env = {
    AI: {
      run,
    },

    DB: {
      prepare,
    } as unknown as D1Database,

    API_SHARED_SECRET:
      "private-secret",

    PUBLIC_API_SECRET:
      "public-secret",

    PUBLIC_INFERENCE_ENABLED:
      "true",
  };

  return {
    env,
    run,
    bind,
    dbRun,
    prepare,
  };
}

function request(
  body: unknown,
  secret = "public-secret"
) {
  return new Request(
    "https://example.test/api/v1/workspace/productivity",

    {
      method: "POST",

      headers: {
        "Content-Type":
          "application/json",

        Authorization:
          `Bearer ${secret}`,

        "X-Arqivo-Visitor-Id":
          visitor,
      },

      body:
        JSON.stringify(body),
    }
  );
}

/* ========================================
   MEDIA TEST FIXTURES
   ======================================== */

function wavFixture() {
  const buffer =
    new ArrayBuffer(46);

  const view =
    new DataView(buffer);

  function tag(
    offset: number,
    value: string
  ) {
    for (
      let i = 0;
      i < value.length;
      i++
    ) {
      view.setUint8(
        offset + i,
        value.charCodeAt(i)
      );
    }
  }

  tag(0, "RIFF");

  view.setUint32(
    4,
    38,
    true
  );

  tag(8, "WAVE");
  tag(12, "fmt ");

  view.setUint32(
    16,
    16,
    true
  );

  view.setUint16(
    20,
    1,
    true
  );

  view.setUint16(
    22,
    1,
    true
  );

  view.setUint32(
    24,
    16000,
    true
  );

  view.setUint32(
    28,
    32000,
    true
  );

  view.setUint16(
    32,
    2,
    true
  );

  view.setUint16(
    34,
    16,
    true
  );

  tag(36, "data");

  view.setUint32(
    40,
    2,
    true
  );

  return btoa(
    String.fromCharCode(
      ...new Uint8Array(buffer)
    )
  );
}

/* ========================================
   TEST SUITE
   ======================================== */

describe(
  "Upgrade 3 productivity engine",
  () => {

    it(
      "parses CSV quoted fields",
      () => {
        expect(
          parseCsv(
            'name,value\n"New York, NY",10\nBoston,20'
          )
        ).toEqual([
          [
            "name",
            "value",
          ],

          [
            "New York, NY",
            "10",
          ],

          [
            "Boston",
            "20",
          ],
        ]);
      }
    );

    it(
      "rejects malformed CSV input",
      () => {
        expect(() =>
          parseCsv(
            "a,b\n1,2,3"
          )
        ).toThrow();

        expect(() =>
          parseCsv(
            'a,b\n"unclosed,2'
          )
        ).toThrow();

        expect(() =>
          analyzeCsv(
            "value,value\n1,2"
          )
        ).toThrow();
      }
    );

    it(
      "calculates accurate numerical statistics",
      () => {
        const result =
          analyzeCsv(
            "month,revenue\nJan,100\nFeb,200\nMar,300"
          );

        expect(
          result.rows.length
        ).toBe(3);

        expect(
          result.statistics
        ).toEqual([
          {
            column:
              "revenue",

            count: 3,
            missing: 0,
            sum: 600,
            mean: 200,
            median: 200,
            min: 100,
            max: 300,
          },
        ]);
      }
    );

    it(
      "handles missing values and excludes mixed columns",
      () => {
        const result =
          analyzeCsv(
            "name,score,mixed\nA,10,hello\nB,,20\nC,30,30"
          );

        expect(
          result.statistics
        ).toHaveLength(1);

        expect(
          result.statistics[0]
        ).toMatchObject({
          column:
            "score",

          count: 2,
          missing: 1,
          mean: 20,
          median: 20,
        });

        const summary =
          JSON.parse(
            analyticsSummary(result)
          );

        expect(
          summary.rows
        ).toBe(3);

        expect(
          summary.numericStatistics
        ).toHaveLength(1);
      }
    );

    it(
      "restricts workflow operations",
      () => {
        expect(
          validateWorkflow([
            "summarize",
            "improve",
          ])
        ).toEqual([
          "summarize",
          "improve",
        ]);

        expect(() =>
          validateWorkflow([
            "summarize",
            "execute_shell",
          ])
        ).toThrow();

        expect(() =>
          validateWorkflow([
            "summarize",
            "improve",
            "review",
          ])
        ).toThrow();
      }
    );

    it(
      "rejects invalid or oversized images",
      () => {
        expect(() =>
          validateImage(
            btoa("not an image")
          )
        ).toThrow();

        expect(() =>
          validateImage(
            "A".repeat(600004)
          )
        ).toThrow();
      }
    );

    it(
      "validates normalized WAV headers",
      () => {
        const wav =
          wavFixture();

        expect(
          validateWav(wav)
        ).toBe(wav);

        expect(() =>
          validateWav(
            btoa("invalid audio")
          )
        ).toThrow();
      }
    );

    it(
      "requires authentication and an atomic reservation",
      async () => {
        const {
          env,
          run,
        } = setup(0);

        const body = {
          action:
            "writing",

          prompt:
            "Write an introduction.",
        };

        expect(
          (
            await handleRequest(
              request(
                body,
                "wrong-secret"
              ),
              env
            )
          ).status
        ).toBe(401);

        expect(
          (
            await handleRequest(
              request(body),
              env
            )
          ).status
        ).toBe(429);

        expect(
          run
        ).not.toHaveBeenCalled();
      }
    );

    it(
      "rejects unsupported actions before inference",
      async () => {
        const {
          env,
          run,
          dbRun,
        } = setup();

        const response =
          await handleRequest(
            request({
              action:
                "unknown",
            }),
            env
          );

        expect(
          response.status
        ).toBe(400);

        expect(
          run
        ).not.toHaveBeenCalled();

        expect(
          dbRun
        ).not.toHaveBeenCalled();
      }
    );

    it(
      "analyzes document text without storing it in telemetry",
      async () => {
        const {
          env,
          run,
          bind,
        } = setup();

        const response =
          await handleRequest(
            request({
              action:
                "documents",

              content:
                "Example private test document.",

              prompt:
                "Summarize this.",
            }),
            env
          );

        expect(
          response.status
        ).toBe(200);

        expect(
          await response.json()
        ).toMatchObject({
          success: true,
          providerCalls: 1,

          answer:
            "Example generated response.",
        });

        expect(
          run
        ).toHaveBeenCalledTimes(1);

        expect(
          JSON.stringify(
            bind.mock.calls
          )
        ).not.toContain(
          "Example private test document."
        );
      }
    );

    it(
      "executes two sequential workflow stages",
      async () => {
        const {
          env,
          run,
        } = setup();

        run
          .mockResolvedValueOnce({
            response:
              "First stage output",
          })
          .mockResolvedValueOnce({
            response:
              "Final stage output",
          });

        const response =
          await handleRequest(
            request({
              action:
                "workflow",

              content:
                "Original workflow input",

              steps: [
                "summarize",
                "improve",
              ],
            }),
            env
          );

        expect(
          response.status
        ).toBe(200);

        expect(
          await response.json()
        ).toMatchObject({
          success: true,

          providerCalls: 2,

          answer:
            "Final stage output",

          outputs: [
            {
              operation:
                "summarize",

              output:
                "First stage output",
            },

            {
              operation:
                "improve",

              output:
                "Final stage output",
            },
          ],
        });

        expect(
          JSON.stringify(
            run.mock.calls[1][1]
          )
        ).toContain(
          "First stage output"
        );
      }
    );

    it(
      "uses the transcription model",
      async () => {
        const {
          env,
          run,
        } = setup();

        run.mockResolvedValueOnce({
          text:
            "Example speech transcript.",
        });

        const response =
          await handleRequest(
            request({
              action:
                "transcribe",

              media:
                wavFixture(),
            }),
            env
          );

        expect(
          response.status
        ).toBe(200);

        expect(
          await response.json()
        ).toMatchObject({
          success: true,

          answer:
            "Example speech transcript.",
        });

        expect(
          run.mock.calls[0][0]
        ).toBe(
          PRODUCTIVITY_MODELS.transcription
        );
      }
    );

    it(
      "encodes speech output as an MP3 data URI",
      async () => {
        const {
          env,
          run,
        } = setup();

        run.mockResolvedValueOnce(
          new Uint8Array([
            73,
            68,
            51,
          ])
        );

        const response =
          await handleRequest(
            request({
              action:
                "speak",

              content:
                "Hello from Arqivo AI.",

              voice:
                "luna",
            }),
            env
          );

        expect(
          response.status
        ).toBe(200);

        expect(
          await response.json()
        ).toMatchObject({
          success: true,

          audio:
            "data:audio/mpeg;base64,SUQz",
        });
      }
    );

    it(
      "retrieves real-format source records before synthesis",
      async () => {
        const {
          env,
          run,
        } = setup();

        const mockedFetch =
          vi.fn()
            .mockResolvedValue(
              Response.json({
                pages: [
                  {
                    title:
                      "Computer science",

                    key:
                      "Computer_science",

                    excerpt:
                      "Computer science studies computation.",
                  },
                ],
              })
            );

        vi.stubGlobal(
          "fetch",
          mockedFetch
        );

        run.mockResolvedValueOnce({
          response:
            "Computer science studies computation [R1].",
        });

        try {
          const response =
            await handleRequest(
              request({
                action:
                  "research",

                prompt:
                  "Computer science",
              }),
              env
            );

          expect(
            response.status
          ).toBe(200);

          expect(
            await response.json()
          ).toMatchObject({
            success: true,

            providerCalls: 1,

            sources: [
              {
                label:
                  "R1",

                title:
                  "Computer science",

                url:
                  "https://en.wikipedia.org/wiki/Computer_science",
              },
            ],
          });

          expect(
            mockedFetch
          ).toHaveBeenCalledTimes(1);
        } finally {
          vi.unstubAllGlobals();
        }
      }
    );
  }
);