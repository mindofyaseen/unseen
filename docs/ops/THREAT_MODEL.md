# Threat model

STRIDE over the parts of Unseen that face the internet (WA-12, SEC01-BP07). Assets in order of harm: children's names linked to their work, teacher accounts, AI spend, the integrity of what a blind student hears.

| Entry point | Threat | What stops it | Left over |
|---|---|---|---|
| Photo, page and PDF uploads | Prompt injection in the image text makes the model lie or call tools | Extraction output is validated with the Tactile schema; the deterministic verifier and render back check (ADR-020); injection case in the golden set (WA-2) | A plausible but wrong diagram that passes checks; mitigated by the confidence spoken to the student |
| PDF opened in the browser (`/book`) | A crafted PDF runs script (pdf.js advisory) | pdfjs-dist 6 (fixed), `npm audit` gate in CI, CodeQL | New advisories between Dependabot runs |
| Tutor, assistant, voice intent | Jailbreak, harmful answers, a tool the student did not ask for | Bedrock Guardrail on input and output, forced tool choice from a whitelist, the browser runs only whitelisted actions, `maxTokens` on every call | Off topic but harmless answers |
| Paid AI and Polly routes | Spend abuse (denial of wallet) | Per network rate limits, daily AI budget, global daily Polly cap, tours only of trusted text | One network can use its whole hourly share |
| Homework, live and study class codes | Guessing a code to read or post as a student | Six digit codes, join rate limits, classes expire, RLS keeps reads to the teacher | A student who has a code can post under any first name |
| Teacher sign-in | Credential stuffing, session theft | Amplify auth with its own rate limits, HTTPS only, cookies scoped to the app | No MFA for teachers yet |
| Teacher data routes | One teacher reading another's rows | Postgres RLS on every table with `(select auth.uid())`; user id taken from the session, never the body | None known |
| Account deletion | Deleting by accident or by a misheard voice command | Needs the typed words "delete my account"; no voice command maps to it | None known |
| LTI launch | Forged launch from a fake platform | JWT signature checked against registered platform keys (`LTI_PLATFORMS`), nonce and audience checked | Only as safe as the platform's key handling |
| Embed player (`/embed`) | Using the frame to run script on a host site, or clickjacking | The diagram travels in the link and is schema validated; nothing is stored; only the embed route may be framed | None known |
| Supply chain | A malicious or vulnerable dependency | Lock file, `npm ci`, audit gate, Dependabot, CodeQL | Zero day in a dependency |
| AWS account | Leaked keys, too broad roles | Least privilege environment role, secrets only in Amplify secrets, session policy per deployment | WA-6: IAM users without MFA (needs the account owner) |

**Spoofing what a blind student hears** is the threat unique to Unseen: a wrong diagram cannot be seen to be wrong. Every AI result therefore carries a spoken confidence, exact engine math replaces model numbers where it can (ADR-029, ADR-031), and a teacher can verify library diagrams before they are published.
