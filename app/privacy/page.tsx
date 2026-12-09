import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy | Unseen",
  description: "What Unseen stores, what it never stores, how long data is kept and how to delete it.",
};

/** Plain English privacy notice (ADR-023). The retention periods match migrations/*_data_retention.sql. */
export default function Page() {
  return (
    <main id="main" style={{ maxWidth: "44rem", margin: "0 auto", padding: "2rem 1.25rem", lineHeight: 1.6 }}>
      <h1>Privacy at Unseen</h1>
      <p>
        Unseen is a learning tool for blind and low vision students and their teachers. We keep as little as we can, we never sell
        anything and we never use what students do to train AI models.
      </p>

      <h2>What students share</h2>
      <ul>
        <li>Students do not make accounts. Explore STEM, the Blindfold Challenge, tours and the tutor work without signing in.</li>
        <li>
          To hand in homework or join a live class, a student types a first name. That first name, the answer and the score are kept
          so the teacher can see them.
        </li>
        <li>
          Lesson progress (which topics a student has studied, practised and mastered) stays in the student&apos;s own browser. It
          leaves the device only if the student joins a teacher&apos;s study class: then the first name they type and their best
          practice scores are kept so the teacher can help. The student can leave the class at any time, which deletes both.
        </li>
        <li>
          Challenge results are kept without any name or address (only the score, the time taken and whether keys, touch or voice
          were used) to show the impact of the project.
        </li>
      </ul>

      <h2>What we never store</h2>
      <ul>
        <li>Questions asked to the AI tutor and their answers.</li>
        <li>Voice. Speech is turned into text by the student&apos;s own browser, and the text of a command is never saved.</li>
        <li>IP addresses. Rate limits use a salted one way hash that cannot be turned back into an address.</li>
      </ul>

      <h2>What teachers share</h2>
      <ul>
        <li>The email and name used to sign in, and the school if given.</li>
        <li>Diagrams the teacher saves or publishes, homework they set and live classes they run.</li>
        <li>Photos uploaded to Photo to Tactile, and the diagram made from them.</li>
      </ul>

      <h2>How long we keep it</h2>
      <table>
        <caption>Retention periods. Deletion runs automatically once a day.</caption>
        <thead>
          <tr>
            <th scope="col">Data</th>
            <th scope="col">Deleted after</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Live classes and the signals students sent in them</td>
            <td>2 days after the class ends</td>
          </tr>
          <tr>
            <td>Homework submissions (first name, answer and score)</td>
            <td>180 days</td>
          </tr>
          <tr>
            <td>Study class members (first name and best practice scores)</td>
            <td>Until the student leaves or the teacher removes them; deleted after 365 days without practice</td>
          </tr>
          <tr>
            <td>Uploaded photos</td>
            <td>30 days</td>
          </tr>
          <tr>
            <td>Photo to Tactile results</td>
            <td>90 days, or 7 days if the conversion did not finish</td>
          </tr>
          <tr>
            <td>Rate limit counters</td>
            <td>30 days</td>
          </tr>
          <tr>
            <td>Teacher accounts, saved diagrams and homework</td>
            <td>Until the teacher deletes them or the account</td>
          </tr>
        </tbody>
      </table>

      <h2>Your choices</h2>
      <ul>
        <li>A teacher can download everything their account holds, as one file, at any time.</li>
        <li>A teacher can delete a student&apos;s homework, a study class member, a class or a saved diagram at any time.</li>
        <li>A teacher can delete their whole account. Everything it owns is deleted at once, and this cannot be undone.</li>
        <li>A student can leave a study class from their own device, which deletes their name and scores straight away.</li>
        <li>A student, or a parent, who wants a submission removed can ask the teacher, who can delete it straight away.</li>
      </ul>

      <h2>Where data lives</h2>
      <p>
        Unseen runs on Amazon Web Services. Data is encrypted in transit and at rest. Narration audio is made by Amazon Polly from
        diagram text only, and the AI tutor and Photo to Tactile use Amazon Bedrock, which does not use what it is sent to train models.
      </p>

      <p>
        <Link href="/">Back to Unseen</Link>
      </p>
    </main>
  );
}
