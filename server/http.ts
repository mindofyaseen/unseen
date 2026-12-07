import "server-only";

/** JSON response that is never cached by browsers or the CDN. */
export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });
