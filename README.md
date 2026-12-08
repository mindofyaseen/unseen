# Unseen

**A hardware-free STEM lab for blind and low-vision students.** Unseen turns graphs, circuits and diagrams into spatial audio, haptics, Braille and 3D-printable relief, right in the browser, so blind students and sighted teachers can learn and solve problems together.

Built on AWS Amplify Gen 3, Amazon Bedrock and AWS AppSync Events for the AWS "Amplify Your Ideas" hackathon (#social-good).

> Status (2026-12-08): live on the `preview` environment with the Blindfold Challenge, sound exploration in seven STEM categories, Equation and Photo to Tactile, the Teacher Studio, the Open Tactile Library, homework with Draw Back, the Live Inclusive Classroom, and Braille and 3D print touch copies. Next: Polly audio tours, the Impact Dashboard, the Blind Persona Simulator and the AI Audio Tutor.

## Why

Screen readers cannot read visual diagrams, and tactile Braille embossers cost $3,000 to $5,000. Most blind students around the world never get a usable version of the graphs and circuits their classmates see.

## Technical innovation and originality

- **Hearing a graph:** pitch is height, the left and right ears are position, and distinct sounds mark peaks, zeros and crossings. Landmarks are computed from the math, not guessed.
- **Photo to Tactile:** a vision model reads a textbook photo into Tactile JSON, a second model checks it blind, and the app shows an honest confidence.
- **Equation to Tactile:** exact, verified diagrams with no AI at all.
- **Touch copies:** our own UEB and Nemeth Braille translator and one millimetre layout shared by swell paper, embosser PDF and a 3D printable STL ([ADR-018](docs/DECISIONS.md), [ADR-019](docs/DECISIONS.md)).
- **Live Inclusive Classroom:** the teacher moves a graph and every blind student hears it change, over AWS AppSync Events with a server-side channel lock.

## Craft and execution

- TypeScript monorepo: `@unseen/tactile-schema`, `@unseen/engine`, `@unseen/braille` and `@unseen/relief`, with 199 unit tests.
- Postgres with row level security on every table, Better Auth, and server-side grading so scores cannot be forged.
- Live end to end checks on the deployed app, measured latency with `Server-Timing`, and Well-Architected reviews at every milestone ([docs/WELL_ARCHITECTED.md](docs/WELL_ARCHITECTED.md)).
- Audio carries every feature alone; everything works with the keyboard and a screen reader.

## Usefulness and impact

Only a browser and headphones are needed. A teacher can publish a checked diagram once and every student can explore it, set it as homework with a code, teach it live to the whole class, or print a touch copy on swell paper or a home 3D printer.

## Creativity and storytelling

The Blindfold Challenge lets any sighted visitor feel the problem in one minute: find the top of a curve with your eyes closed. The demo follows one lesson from a textbook photo to a live class to a 3D printed graph in a student's hands.

## Docs

- [Architecture](docs/ARCHITECTURE.md)
- [Tactile JSON schema](docs/TACTILE_SCHEMA.md)
- [Decision log](docs/DECISIONS.md)
- [Features and roadmap](docs/FEATURES.md)
- [Frontend handoff](docs/API_HANDOFF.md)
- [Hackathon submission checklist](docs/SUBMISSION.md)
- [Product master plan (PDF)](docs/product/unseen-product-master-plan.pdf)

## License

[MIT](LICENSE)
