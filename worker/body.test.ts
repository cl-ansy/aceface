import { describe, expect, test } from "vitest";

import { readBody } from "./body.ts";

function requestWith(body: BodyInit | null): Request {
  return new Request("https://gambaly.com", { method: "POST", body });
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
