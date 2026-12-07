import "server-only";

/** JSON response that is never cached by browsers or the CDN. */
export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

/**
 * Long work behind a keep-alive stream.
 *
 * Measured on Amplify Gen 3 (2026-12-07): a response whose first byte takes longer than about
 * 25 seconds is cut off with a 504, although the function itself may run for 60 seconds.
 * This sends headers and a space at once, a space every 5 seconds while the work runs, then the
 * JSON body. Leading whitespace is valid JSON. The HTTP status is always 200, so failures carry
 * `error` and `httpStatus` in the body instead.
 */
export function streamJson(work: () => Promise<{ status: number; body: unknown }>): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      controller.enqueue(encoder.encode(" "));
      const timer = setInterval(() => controller.enqueue(encoder.encode(" ")), 5_000);
      let payload: unknown;
      try {
        const { status, body } = await work();
        payload = status >= 400 && body && typeof body === "object" ? { ...body, httpStatus: status } : body;
      } catch (error) {
        console.error(JSON.stringify({ msg: "streamed work failed", error: String(error) }));
        payload = { error: "internal_error", httpStatus: 500 };
      } finally {
        clearInterval(timer);
      }
      controller.enqueue(encoder.encode(JSON.stringify(payload)));
      controller.close();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" },
  });
}
