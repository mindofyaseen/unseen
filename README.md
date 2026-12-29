# Unseen

**A hardware-free STEM lab for blind and low-vision students.** Unseen turns graphs, circuits and diagrams into spatial audio, haptics, Braille and 3D-printable relief, right in the browser, so blind students and sighted teachers can learn and solve problems together.

Built on AWS Amplify Gen 3, Amazon Bedrock and AWS AppSync Events for the AWS "Amplify Your Ideas" hackathon (#social-good).

> Status (2026-12-29): Unseen 2.0 is built and live on production, with the same code on `preview` and `main`. All evidence so far is automated; no real blind student or teacher has tested it yet.

## What is new in Unseen 2.0

- **Start here** (`/start`): five short steps for a first visit, from headphones to a first graph and a cloud story.
- **Document reader** (`/v2/reader`): a PDF, a page photo or a WhatsApp chat read sentence by sentence. At a diagram the AI Conductor walks the graph by sound, asks for a guess and hands back.
- **Math scratchpad** (`/v2/scratchpad`): working written step by step, each step checked against the one before, any step heard again with Alt and a number.
- **AWS Playground by Ear** (`/v2/cloud`): stories, guided builds, calm crises and "Hear it breathe", where a system plays as sound before and after a change. It runs in the browser with no AWS account.
- **Cloud practice track** (`/v2/cloud/track`): 30 practice questions with spaced repetition. It does not certify anyone.
- **Tour maker** (`/v2/tour-maker`): make a spoken tour of a diagram.
- **Lights Out** (`/v2/lights-out`): two minutes in a blind student's place for a sighted visitor.
- **Live outage drill**: in a live class the teacher starts a drill, every student hears the briefing and any student can send a fix.
- **Also new:** a three layer explorer, a chemistry lab, a classroom laser pointer with QR join, a workload recorder (`/v2/tlx`), a teacher kit, offline tours, syllabus mapping, a cost page and four physical exports (STL, swell paper, slate and stylus PDF, glue gun stencil).

## Why

Screen readers cannot read visual diagrams, and tactile Braille embossers are costly and rare in schools. Most blind students around the world never get a usable version of the graphs and circuits their classmates see.

## Technical innovation and originality

- **Hearing a graph:** pitch is height, the left and right ears are position, and distinct sounds mark peaks, zeros and crossings. Landmarks are computed from the math, not guessed.
- **Photo to Tactile:** a vision model reads a textbook photo into Tactile JSON, a second model checks it blind, and the app shows an honest confidence.
- **Equation to Tactile:** exact, verified diagrams with no AI at all.
- **Touch copies:** our own UEB and Nemeth Braille translator and one millimetre layout shared by swell paper, embosser PDF and a 3D printable STL ([ADR-018](docs/DECISIONS.md), [ADR-019](docs/DECISIONS.md)).
- **Live Inclusive Classroom:** the teacher moves a graph and every blind student hears it change, over AWS AppSync Events with a server-side channel lock.

## Craft and execution

- TypeScript monorepo: `@unseen/tactile-schema`, `@unseen/engine`, `@unseen/braille` and `@unseen/relief`, with 1693 unit tests across the repo (2026-12-29).
- Postgres with row level security on every table, Better Auth, and server-side grading so scores cannot be forged.
- Live end to end checks on the deployed app, measured latency with `Server-Timing`, and Well-Architected reviews at every milestone ([docs/WELL_ARCHITECTED.md](docs/WELL_ARCHITECTED.md)).
- Audio carries every feature alone; everything works with the keyboard and a screen reader.

## Usefulness and impact

Only a browser and headphones are needed. A teacher can publish a checked diagram once and every student can explore it, set it as homework with a code, teach it live to the whole class, or print a touch copy on swell paper or a home 3D printer.

## Creativity and storytelling

The Blindfold Challenge lets any sighted visitor feel the problem in one minute: find the top of a curve with your eyes closed. The demo follows one lesson from a textbook photo to a live class to a 3D printed graph in a student's hands.

## Built with the AWS Agent Toolkit

The coding agents that built Unseen loaded the matching AWS Agent Toolkit skill before any AWS work: `aws-amplify` for hosting, Postgres and secrets, `amazon-bedrock` for model calls, `aws-serverless` for scheduled and event work and `aws-well-architected-review` for reviews at each milestone. Commands and limits came from those skills, not from guesses. Three examples in this repo:

- **The rule itself.** [CLAUDE.md](CLAUDE.md) tells every agent to "Load the matching Agent Toolkit skill before AWS work" and never to mix Amplify Gen 2 and Gen 3 commands.
- **Infrastructure as code.** [infra/environment.yaml](infra/environment.yaml) defines the per environment media bucket, the AppSync Events API and its class namespace and the Amplify environment role. [infra/ops.yaml](infra/ops.yaml) adds the budget, CloudWatch alarms and the SNS alert topic.
- **Bounded Bedrock calls.** Every Converse call sets `maxTokens` (for example 900 for the tutor in `server/ai/tutor.ts` and 400 for voice in `server/ai/voiceintent.ts`), and [server/ai/converse.ts](server/ai/converse.ts) reports an answer that stopped at `maxTokens` instead of using a cut off answer. All output is checked against the Tactile schema.

## Docs

- [Architecture](docs/ARCHITECTURE.md)
- [Tactile JSON schema](docs/TACTILE_SCHEMA.md)
- [Decision log](docs/DECISIONS.md)
- [Features and roadmap](docs/FEATURES.md)
- [Frontend handoff](docs/API_HANDOFF.md)
- [Hackathon submission checklist](docs/SUBMISSION.md)
- [Demo script](docs/launch/DEMO_SCRIPT.md), [article draft](docs/launch/ARTICLE_DRAFT.md) and [user session kit](docs/launch/SESSION_KIT.md)
- [Product master plan (PDF)](docs/product/unseen-product-master-plan.pdf)

## License

[MIT](LICENSE)
