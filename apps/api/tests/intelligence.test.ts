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
  EMBEDDING_MODEL,
  splitDocuments,
  packVector,
  unpackVector,
  cosine,
  rank,
  readIndex,
  daysUntil,
  executeTool,
  readCase,
} from "../src/services/intelligence";

const visitor =
  "550e8400-e29b-41d4-a716-446655440000";

function vector(position: number) {
  const values =
    Array<number>(384).fill(0);

  values[position] = 1;

  return values;
}

function setup(changes = 1) {
  const run = vi
    .fn<
      (
        model: string,
        input: Record<string, unknown>
      ) => Promise<unknown>
    >()
    .mockImplementation(
      async (model, input) => {
        if (
          model === EMBEDDING_MODEL
        ) {
          const texts =
            input.text as string[];

          return {
            data: texts.map(
              () => vector(0)
            ),
          };
        }

        if (input.response_format) {
          return {
            response: {
              plan:
                "Count the words in the supplied reference.",

              tool:
                "word_count",

              argument:
                "reference",
            },
          };
        }

        return {
          response:
            "Example generated answer [S1].",
        };
      }
    );

  const dbRun = vi
    .fn()
    .mockResolvedValue({
      success: true,

      meta: {
        changes,
      },
    });

  const all = vi
    .fn()
    .mockResolvedValue({
      success: true,
      results: [],
    });

  const bind = vi
    .fn<
      (...args: unknown[]) => unknown
    >()
    .mockReturnValue({
      run: dbRun,
      all,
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

    PUBLIC_API_SECRET:
      "public-secret",

    API_SHARED_SECRET:
      "private-secret",

    PUBLIC_INFERENCE_ENABLED:
      "true",
  };

  return {
    env,
    run,
    dbRun,
    prepare,
    bind,
    all,
  };
}

function request(
  body: unknown,
  secret = "public-secret"
) {
  return new Request(
    "https://example.test/api/v1/workspace/intelligence",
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

      body: JSON.stringify(body),
    }
  );
}

describe(
  "Upgrade 2 intelligence engine",
  () => {

    it(
      "creates bounded overlapping document passages",
      () => {
        const chunks =
          splitDocuments([
            {
              title: "Policy",

              text:
                "Important policy information. "
                  .repeat(70),
            },
          ]);

        expect(
          chunks.length
        ).toBeGreaterThan(1);

        expect(
          chunks.every(
            chunk =>
              new TextEncoder()
                .encode(chunk.text)
                .length <= 450
          )
        ).toBe(true);

        expect(
          new Set(
            chunks.map(c => c.id)
          ).size
        ).toBe(chunks.length);
      }
    );

    it(
      "rejects oversized and invalid knowledge bases",
      () => {
        expect(() =>
          splitDocuments([])
        ).toThrow();

        expect(() =>
          splitDocuments([
            {
              title: "Large",

              text:
                "a".repeat(3601),
            },
          ])
        ).toThrow();

        expect(() =>
          splitDocuments(
            Array.from(
              { length: 4 },
              (_, i) => ({
                title: `Document ${i}`,
                text: "Content",
              })
            )
          )
        ).toThrow();
      }
    );

    it(
      "encodes and validates 384-dimensional embeddings",
      () => {
        const packed =
          packVector(vector(0));

        expect(
          packed.length
        ).toBe(512);

        expect(
          unpackVector(packed).length
        ).toBe(384);

        expect(() =>
          packVector([1, 2, 3])
        ).toThrow();

        expect(() =>
          packVector(
            Array(384).fill(0)
          )
        ).toThrow();

        expect(() =>
          unpackVector("invalid")
        ).toThrow();
      }
    );

    it(
      "ranks passages by cosine similarity",
      () => {
        const query =
          packVector(vector(0));

        const chunks = [
          {
            id: "d1-c1",
            title: "Unrelated",
            part: 1,
            text: "Unrelated evidence",

            vector:
              packVector(vector(1)),
          },

          {
            id: "d2-c1",
            title: "Relevant",
            part: 1,
            text: "Relevant evidence",

            vector:
              packVector(vector(0)),
          },
        ];

        const results =
          rank(query, chunks);

        expect(
          results[0].id
        ).toBe("d2-c1");

        expect(
          results[0].label
        ).toBe("S1");

        expect(
          results[0].score
        ).toBeCloseTo(1);

        expect(
          cosine([1, 0], [0, 1])
        ).toBe(0);
      }
    );

    it(
      "rejects duplicate passage identifiers",
      () => {
        const chunk = {
          id: "d1-c1",
          title: "Policy",
          part: 1,
          text: "Policy text",

          vector:
            packVector(vector(0)),
        };

        expect(() =>
          readIndex([
            chunk,
            chunk,
          ])
        ).toThrow();
      }
    );

    it(
      "validates calendar dates and calculates UTC days",
      () => {
        expect(
          daysUntil(
            "2027-01-10",
            new Date(
              "2027-01-01T12:00:00Z"
            )
          )
        ).toBe(9);

        expect(
          daysUntil(
            "2027-01-01",
            new Date(
              "2027-01-02T12:00:00Z"
            )
          )
        ).toBe(-1);

        expect(() =>
          daysUntil("2027-02-30")
        ).toThrow();
      }
    );

    it(
      "executes approved tools and rejects unauthorized tools",
      () => {
        expect(
          executeTool(
            "word_count",
            "reference",
            "Count the words.",
            "one two three"
          )
        ).toBe(
          "reference: 3 whitespace-delimited words."
        );

        expect(() =>
          executeTool(
            "shell",
            "arbitrary command",
            "task",
            "reference"
          )
        ).toThrow();

        expect(() =>
          executeTool(
            "deadline_days",
            "2027-01-01",
            "No deadline supplied",
            ""
          )
        ).toThrow();
      }
    );

    it(
      "rejects invalid case packets",
      () => {
        expect(() =>
          readCase({
            title: "",
            summary: "",
          })
        ).toThrow();

        expect(() =>
          readCase({
            title: "Case",
            summary: "Case details",
            deadline: "invalid",
          })
        ).toThrow();

        expect(
          readCase({
            title: "Case",
            summary: "Case details",
          })
        ).toMatchObject({
          title: "Case",
          deadline: "",
        });
      }
    );

    it(
      "requires authorization and reserves quota before inference",
      async () => {
        const {
          env,
          run,
        } = setup(0);

        const body = {
          action: "index",

          documents: [
            {
              title: "Policy",
              text: "Policy text",
            },
          ],
        };

        expect(
          (
            await handleRequest(
              request(
                body,
                "incorrect-secret"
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
      "builds an index and generates a grounded response",
      async () => {
        const {
          env,
          run,
          bind,
        } = setup();

        const indexed =
          await handleRequest(
            request({
              action: "index",

              documents: [
                {
                  title: "Policy",

                  text:
                    "Manager approval is required.",
                },
              ],
            }),
            env
          );

        expect(
          indexed.status
        ).toBe(200);

        const data =
          await indexed.json() as {
            chunks:
              ReturnType<typeof readIndex>;

            providerCalls: number;
          };

        expect(
          data.chunks.length
        ).toBe(1);

        expect(
          data.providerCalls
        ).toBe(1);

        const answer =
          await handleRequest(
            request({
              action: "ask",

              question:
                "What approval is required?",

              chunks:
                data.chunks,
            }),
            env
          );

        expect(
          answer.status
        ).toBe(200);

        expect(
          await answer.json()
        ).toMatchObject({
          success: true,
          providerCalls: 2,

          sources: [
            {
              label: "S1",
              title: "Policy",
            },
          ],
        });

        expect(
          run
        ).toHaveBeenCalledTimes(3);

        expect(
          JSON.stringify(
            bind.mock.calls
          )
        ).not.toContain(
          "Manager approval is required."
        );
      }
    );

    it(
      "executes separate planner and synthesis agents",
      async () => {
        const {
          env,
          run,
        } = setup();

        const response =
          await handleRequest(
            request({
              action: "agent",
              task: "Count the words",
              reference: "one two three",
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

          plan: {
            tool: "word_count",
            argument: "reference",
          },

          toolResult:
            "reference: 3 whitespace-delimited words.",
        });

        expect(
          run
        ).toHaveBeenCalledTimes(2);
      }
    );

    it(
      "rejects a planner's unauthorized tool request",
      async () => {
        const {
          env,
          run,
        } = setup();

        run.mockResolvedValueOnce({
          response: {
            plan: "Run a command",
            tool: "shell",
            argument: "command",
          },
        });

        const response =
          await handleRequest(
            request({
              action: "agent",
              task: "Analyze the case.",
            }),
            env
          );

        expect(
          response.status
        ).toBe(502);

        expect(
          run
        ).toHaveBeenCalledTimes(1);
      }
    );

    it(
      "executes the case intelligence pipeline",
      async () => {
        const {
          env,
          run,
        } = setup();

        const response =
          await handleRequest(
            request({
              action: "case",

              packet: {
                title: "Case",

                summary:
                  "A fictional reimbursement case.",

                requestedAction:
                  "Review evidence",
              },
            }),
            env
          );

        expect(
          response.status
        ).toBe(200);

        const data =
          await response.json() as {
            providerCalls: number;
            stages: unknown[];
          };

        expect(
          data.providerCalls
        ).toBe(2);

        expect(
          data.stages
        ).toHaveLength(5);

        expect(
          run
        ).toHaveBeenCalledTimes(2);
      }
    );

    it(
      "scopes audit reads to the verified visitor without inference",
      async () => {
        const {
          env,
          run,
          bind,
          dbRun,
        } = setup();

        const response =
          await handleRequest(
            request({
              action: "audit",
            }),
            env
          );

        expect(
          response.status
        ).toBe(200);

        expect(
          bind
        ).toHaveBeenCalledWith(
          visitor
        );

        expect(
          run
        ).not.toHaveBeenCalled();

        expect(
          dbRun
        ).not.toHaveBeenCalled();
      }
    );
  }
);