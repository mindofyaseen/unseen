import { tactileJsonSchema } from "@unseen/tactile-schema";

export const dynamic = "force-static";

/**
 * Tactile JSON v1 as an open standard (ADR-035): the JSON Schema (draft 2020-12) at a stable URL,
 * free to use under the MIT licence, readable from any site.
 */
export function GET() {
  const schema = {
    title: "Tactile JSON v1",
    description:
      "A diagram described for hearing, touch, Braille and 3D relief: elements, landmarks, parameters and narration. MIT licence.",
    ...tactileJsonSchema(),
  };
  return new Response(JSON.stringify(schema, null, 2), {
    headers: {
      "content-type": "application/schema+json; charset=utf-8",
      "access-control-allow-origin": "*",
      "cache-control": "public, max-age=3600",
    },
  });
}
