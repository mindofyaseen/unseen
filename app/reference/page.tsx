import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Reference client | Unseen",
  description: "Plain, fully accessible pages that exercise every Unseen feature without the 3D interface.",
};

export default function Page() {
  return (
    <main id="main">
      <h1>Unseen reference client</h1>
      <p>
        These plain pages exercise every core feature with no visual design. They are the accessibility baseline and the
        proof that the backend and engine work before the 3D interface is layered on top.
      </p>
      <ul>
        <li>
          <Link href="/reference/challenge">Blindfold Challenge</Link>: find the vertex of a parabola by sound alone.
        </li>
        <li>
          <Link href="/reference/explore">Explore by sound</Link>: graphs and circuits with landmarks, both navigation
          modes and live parameter sliders.
        </li>
        <li>
          <Link href="/reference/photo">Photo to Tactile</Link>: photograph a graph or circuit and explore it.
        </li>
        <li>
          <Link href="/reference/equation">Equation to Tactile</Link>: type an equation and see its verification report.
        </li>
        <li>
          <Link href="/reference/page-lesson">Page to lesson</Link>: photograph a whole textbook page and hear it as one lesson.
        </li>
        <li>
          <Link href="/reference/surface">Surfaces</Link>: hear a 3D surface z = f(x, y) by walking it with the arrow keys.
        </li>
        <li>
          <Link href="/reference/library">Open Tactile Library</Link>: search diagrams checked by teachers.
        </li>
        <li>
          <Link href="/reference/teacher">Teacher</Link>: sign in, publish diagrams, set homework and replay how students
          solved it.
        </li>
        <li>
          <Link href="/reference/join">Join a live class</Link>: enter the teacher&apos;s 6 digit code and hear the diagram
          change live.
        </li>
        <li>
          <Link href="/reference/homework">Homework</Link>: enter a code from your teacher and solve it by sound.
        </li>
      </ul>
    </main>
  );
}
