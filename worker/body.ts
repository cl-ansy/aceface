import type { z } from "zod";

import type { RouteError } from "../apiContract.ts";
import { errorResponse } from "./errorResponse.ts";
import { BAD_REQUEST, PAYLOAD_TOO_LARGE } from "./status.ts";

/**
 * The body's text, or null once it runs past the limit. It counts the bytes it
 * reads, since a client can leave content-length out.
 */
export async function readBody(
  request: Request,
  maxBytes: number,
): Promise<string | null> {
  if (request.body === null) {
    return "";
  }
  const stream: ReadableStream<unknown> = request.body;
  const decoder = new TextDecoder();
  let text = "";
  let bytesRead = 0;
  for await (const chunk of stream) {
    if (!ArrayBuffer.isView(chunk)) {
      throw new TypeError("A request body streams bytes");
    }
    bytesRead += chunk.byteLength;
    if (bytesRead > maxBytes) {
      return null;
    }
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}

type JsonBody<Body> =
  | { readonly ok: true; readonly body: Body }
  | { readonly ok: false; readonly refusal: Response };

/** The body as the schema has it, or the answer that refuses it. */
export async function readJson<Body>(
  request: Request,
  maxBytes: number,
  schema: z.ZodType<Body>,
  invalidError: RouteError,
): Promise<JsonBody<Body>> {
  const text = await readBody(request, maxBytes);
  if (text === null) {
    return {
      ok: false,
      refusal: errorResponse("bodyTooLarge", PAYLOAD_TOO_LARGE),
    };
  }
  try {
    return { ok: true, body: schema.parse(JSON.parse(text)) };
  } catch {
    return { ok: false, refusal: errorResponse(invalidError, BAD_REQUEST) };
  }
}
