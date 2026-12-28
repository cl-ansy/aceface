import { describe, expect, test } from "vitest";
import { z } from "zod";

import { readBody, readJson } from "./body.ts";

function requestWith(body: BodyInit | null): Request {
  return new Request("https://gambaly.com", { method: "POST", body });
}

const amountSchema = z.object({ amountCents: z.int() });

async function refusalOf(
  ...args: Parameters<typeof readJson>
): Promise<Response> {
  const answer = await readJson(...args);
  if (answer.ok) {
    throw new Error("The body was accepted");
  }
  return answer.refusal;
}

describe("readBody", () => {
  test("reads a body up to the limit", async () => {
    expect(await readBody(requestWith("12345"), 5)).toBe("12345");
  });

  test("refuses a body one byte over", async () => {
    expect(await readBody(requestWith("123456"), 5)).toBeNull();
  });

  test("counts bytes, not characters", async () => {
    expect(await readBody(requestWith("ééé"), 5)).toBeNull();
  });

  test("reads a missing body as empty", async () => {
    expect(await readBody(requestWith(null), 5)).toBe("");
  });

  test("stops reading an endless body with no content-length", async () => {
    let chunksSent = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        chunksSent += 1;
        controller.enqueue(new Uint8Array(4));
      },
    });
    const request = requestWith(endless);

    expect(request.headers.has("content-length")).toBe(false);
    expect(await readBody(request, 10)).toBeNull();
    expect(chunksSent).toBeLessThan(10);
  });
});

describe("readJson", () => {
  test("gives a body that fits", async () => {
    const body = await readJson(
      requestWith('{"amountCents":100}'),
      100,
      amountSchema,
      "invalidAmount",
    );

    expect(body).toEqual({ ok: true, body: { amountCents: 100 } });
  });

  test("answers a 413 for one too large", async () => {
    const answer = await refusalOf(
      requestWith('{"amountCents":100}'),
      5,
      amountSchema,
      "invalidAmount",
    );

    expect(answer.status).toBe(413);
    expect(await answer.json()).toEqual({ error: "bodyTooLarge" });
  });

  test.each(["not json", '{"amountCents":"100"}'])(
    "answers a 400 with the route's error for one that doesn't parse, %s",
    async (text) => {
      const answer = await refusalOf(
        requestWith(text),
        100,
        amountSchema,
        "invalidAmount",
      );

      expect(answer.status).toBe(400);
      expect(await answer.json()).toEqual({ error: "invalidAmount" });
    },
  );
});
