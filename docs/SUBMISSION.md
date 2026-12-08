# Hackathon Submission Checklist

AWS "Amplify Your Ideas" (#social-good). Submission deadline: 2027-01-15. Keep this file current; tick items only when they are done and checked.

## Judging criteria (official rules)

Four criteria, 25% each. **Tie-breaker: Technical innovation and originality.** The README and the article use these exact headings.

| Criterion | Weight | Where Unseen shows it |
|---|---|---|
| Technical innovation and originality | 25% (tie-breaker) | Spatial sonification engine with landmarks; Photo to Tactile with a second blind model check and honest confidence; exact Equation to Tactile with no AI; our own UEB and Nemeth translator and one tactile layout shared by swell paper, embosser and 3D print (ADR-018, ADR-019); Live Classroom on AppSync Events with the channel lock (WA-1) |
| Craft and execution | 25% | 199 unit tests, live end to end checks (Phase 4 27/27, Phase 5 32/32), row level security on every table, Well-Architected reviews, measured latency, Server-Timing, keyboard and screen reader first |
| Usefulness and impact | 25% | Tactile graphics cost thousands of dollars and most blind students never get them; Unseen needs only a browser and headphones, works for the teacher and the whole class at once, and prints a touch copy on swell paper or a home 3D printer |
| Creativity and storytelling | 25% | The Blindfold Challenge (sighted judges feel the problem in one minute), the teacher moving a graph while every blind student hears it change, the touch copy in hand |

## Required submission components

From the Builder Center event page (re-check against the full official rules).

- [ ] Proof that the Amplify skill was installed in the AWS Agent Toolkit and used to build the app (screenshot)
- [x] Web app deployed on AWS Amplify on the free tier (`preview` live; `production` deploy waits for a human yes)
- [ ] Working app at a public URL reachable during judging (production URL; the daily health ping keeps the backend awake)
- [x] Public GitHub repository with the code and a README
- [x] OSI approved open source license: MIT (`LICENSE`, `"license": "MIT"` in every `package.json`; no GPL dependencies, checked 2026-12-08)
- [ ] Demo video under 3 minutes (checklist below)
- [ ] Article (checklist below)

## Article checklist

- [ ] Uses the four criteria above as its section headings, in this order:
  1. Technical innovation and originality
  2. Craft and execution
  3. Usefulness and impact
  4. Creativity and storytelling
- [ ] Covers all 7 mandatory article points from the official rules. **Paste the exact wording here when the rules page lists them:**
  1. (to fill from the official rules)
  2. (to fill from the official rules)
  3. (to fill from the official rules)
  4. (to fill from the official rules)
  5. (to fill from the official rules)
  6. (to fill from the official rules)
  7. (to fill from the official rules)
- [ ] At least 500 words (roadmap target)
- [ ] Quotes from real blind students or teachers, with their consent (F-backlog: blind school testing in Pakistan)

## Demo video checklist

- [ ] Shorter than 3 minutes
- [ ] Says aloud the words "AWS Amplify your Ideas Competition"
- [ ] Video description starts with `#AWSAmplifyCompetition`
- [ ] Shows the deployed app at its public URL, not a local build
- [ ] Every feature in the video also works with audio alone (no step depends on seeing the screen)
- [ ] Suggested order: Blindfold Challenge (30 s), photo of a textbook graph to sound (40 s), teacher moves the graph and a student hears it live (40 s), touch copy in hand (30 s), architecture and AWS services (20 s)

## Before submitting

- [ ] Production deploy (human yes), then the live checks on the production URL
- [ ] Well-Architected review closed with no open high risk (docs/WELL_ARCHITECTED.md)
- [ ] Test accounts and test data removed from production
- [ ] README status, screenshots and links current
