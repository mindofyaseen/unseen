import type { Metadata } from "next";
import TeacherClient from "./TeacherClient";

export const metadata: Metadata = { title: "Teacher | Unseen", description: "Sign in, build the library, set homework and replay how students solved it." };

export default function Page() {
  return <TeacherClient />;
}
