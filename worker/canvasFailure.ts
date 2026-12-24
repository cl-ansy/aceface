import { z } from "zod";

import { readBody } from "./body.ts";
import { ipFrom } from "./clientIp.ts";
import {
  BAD_REQUEST,
  NO_CONTENT,
  PAYLOAD_TOO_LARGE,
  TOO_MANY_REQUESTS,
} from "./status.ts";

const MAX_BODY_BYTES = 32 * 1024;
const MAX_TEXT_LENGTH = 2000;

const text = z.string().max(MAX_TEXT_LENGTH);
const failureSchema = z.object({
  kind: z.enum(["noWebGL", "crashed"]),
  message: text,
  stack: text.nullable(),
  reason: text.nullable(),
});

/** Logs that a page couldn't draw the table. It needs no session, since that can happen before there's a guest. */
export async function postCanvasFailure(
  request: Request,
  limiter: RateLimit,
): Promise<Response> {
  const { success: isWithinLimit } = await limiter.limit({
    key: ipFrom(request.headers),
  });
  if (!isWithinLimit) {
    return new Response(null, { status: TOO_MANY_REQUESTS });
  }
  const body = await readBody(request, MAX_BODY_BYTES);
  if (body === null) {
    return new Response(null, { status: PAYLOAD_TOO_LARGE });
  }
  const failure = parseFailure(body);
  if (failure === null) {
    return new Response(null, { status: BAD_REQUEST });
  }
  console.info(
    JSON.stringify({
      log: "canvasFailed",
      ...failure,
      userAgent: request.headers.get("user-agent"),
    }),
  );
  return new Response(null, { status: NO_CONTENT });
}

function parseFailure(body: string): z.infer<typeof failureSchema> | null {
  try {
    return failureSchema.parse(JSON.parse(body));
  } catch {
    return null;
  }
}
