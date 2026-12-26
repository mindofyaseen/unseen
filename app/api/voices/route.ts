import { LANGUAGES, SPEEDS, STYLES } from "@unseen/engine";
import { cached } from "@/server/http";

export const dynamic = "force-static";

/** The voice catalog (ADR-021): languages, voices and speaking styles, fixed when the app is built. */
export const GET = () =>
  cached({ languages: LANGUAGES, styles: STYLES, speeds: SPEEDS });
