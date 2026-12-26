import Link from "next/link";
import m from "./make.module.css";

/**
 * The daily AI budget or limit is spent: what cannot run, what is kept, and the routes that still
 * work (Design Plan, "Result and budget"). Never an invented reset time.
 */
export function BudgetNotice({ message }: { message: string }) {
  return (
    <div className={m.budget} role="status">
      <p>{message}</p>
      <p className={m.choose}>
        <Link href="/equation" className="btn btn-secondary">
          Make it from an equation
        </Link>
        <Link href="/library" className="btn btn-secondary">
          Search the diagram library
        </Link>
      </p>
    </div>
  );
}
