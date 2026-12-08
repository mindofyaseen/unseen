import { LANGUAGES, SPEEDS, STYLES } from "@unseen/engine";

/** The voice catalog (ADR-021): languages, voices and speaking styles. Static, so cached. */
export function GET() {
  return Response.json({ languages: LANGUAGES, styles: STYLES, speeds: SPEEDS }, { headers: { "cache-control": "public, max-age=3600" } });
}
