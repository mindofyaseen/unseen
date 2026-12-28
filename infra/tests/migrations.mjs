// Runs every file in migrations/ on an empty Postgres and checks what the rules promise (WA-14):
// who may read and change what, the totals of the Impact page, retention and the storage limits.
// It also plans every SQL statement of the server, so code and tables cannot drift apart.
//
//   node infra/tests/migrations.mjs postgres://postgres:postgres@localhost:5432/postgres
//
// The database must be new and on this machine. The script refuses any other host and any database
// that already has a table, so it can never touch preview or production.
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const FOLDER = new URL("../../migrations/", import.meta.url);
const SERVER = new URL("../../server/", import.meta.url);
/** Files from here on are applied to a database that already holds data, as on preview. */
const FIRST_WITH_DATA = "20261222204000";

// What Amplify brings: two roles for the Data API and the sign-in schema. Only the parts we use.
const PLATFORM = `
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  create table auth."user" (id text primary key, email text);
  create function auth.uid() returns text language sql stable as
    $$ select nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub' $$;
  grant usage on schema public, auth to anon, authenticated;
`;

const DOC = JSON.stringify({ meta: { title: "Parabola", source: { kind: "photo", imageKey: "uploads/2026-12-01/a.png" } } });
const HEX = (n) => n.toString(16).padStart(32, "0");

/**
 * @param {{ run(sql: string): Promise<unknown>, query(sql: string, values?: unknown[]): Promise<{ rows: any[] }> }} db
 * @returns {Promise<{ name: string, error?: string }[]>} one entry for each check
 */
export async function checkMigrations(db) {
  const one = async (sql, values) => (await db.query(sql, values)).rows[0];
  const results = [];

  const { tables } = await one(`select count(*)::int as tables from pg_tables where schemaname = 'public'`);
  if (tables > 0) throw new Error("This database is not empty. Use a new one.");

  // ---------------------------------------------------------------- apply
  await db.run(PLATFORM);
  let seeded = false;
  for (const file of readdirSync(FOLDER).filter((f) => f.endsWith(".sql")).sort()) {
    if (!seeded && file >= FIRST_WITH_DATA) {
      await seed(db);
      seeded = true;
    }
    try {
      await db.run(`begin;\n${readFileSync(new URL(file, FOLDER), "utf8")}\ncommit;`);
    } catch (error) {
      throw new Error(`${file}: ${error.message}`);
    }
  }

  // ---------------------------------------------------------------- helpers
  /** Every check runs in a transaction that is undone, so no check sees another one's rows. */
  async function check(name, body) {
    await db.run("begin");
    try {
      await body();
      results.push({ name });
    } catch (error) {
      results.push({ name, error: error.message });
    } finally {
      await db.run("rollback");
    }
  }
  const equal = (actual, expected, what) => {
    const [a, b] = [JSON.stringify(actual), JSON.stringify(expected)];
    if (a !== b) throw new Error(`${what}: expected ${b}, got ${a}`);
  };
  /** The statement must fail with this SQLSTATE. */
  async function refuses(code, sql, values) {
    await db.run("savepoint attempt");
    let got = "no error";
    try {
      await db.query(sql, values);
    } catch (error) {
      got = error.code;
    }
    await db.run("rollback to savepoint attempt");
    equal(got, code, sql);
  }
  /** Runs as the Data API would for a visitor (no id) or a teacher. */
  async function as(userId, body) {
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [userId ? JSON.stringify({ sub: userId }) : ""]);
    await db.run(`set local role ${userId ? "authenticated" : "anon"}`);
    await body();
    await db.run("reset role");
  }
  const total = async (metric) => {
    const row = await one(`select coalesce(sum(events), 0)::int as events, coalesce(sum(total), 0)::int as total from public.impact_daily where metric = $1`, [metric]);
    return [row.events, row.total];
  };
  const SERVER_ONLY = ["classrooms", "classroom_signals", "ai_jobs", "challenge_runs", "usage_counters", "impact_daily", "feedback"];

  // ---------------------------------------------------------------- the whole schema
  await check("row level security is on for every table", async () => {
    const { rows } = await db.query(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`);
    equal(rows, [], "tables without it");
  });
  await check("no function runs with its owner's rights", async () => {
    const { rows } = await db.query(`select proname from pg_proc where pronamespace = 'public'::regnamespace and prosecdef`);
    equal(rows, [], "security definer functions");
  });
  await check("no function of ours can be called by a browser", async () => {
    const { rows } = await db.query(
      `select proname from pg_proc where pronamespace = 'public'::regnamespace and (has_function_privilege('anon', oid, 'execute') or has_function_privilege('authenticated', oid, 'execute'))`,
    );
    equal(rows, [], "functions a browser may call");
  });

  await check("every statement of the server fits the tables", async () => {
    const statements = await serverStatements();
    const wrong = [];
    for (const { where, sql } of statements) {
      if (sql === null) {
        wrong.push(`${where} is put together at run time and cannot be checked`);
        continue;
      }
      await db.run("savepoint attempt");
      await db.run(`explain (generic_plan) ${sql}`).catch((error) => wrong.push(`${where} ${error.message}`));
      await db.run("rollback to savepoint attempt");
    }
    equal([statements.length > 50, wrong], [true, []], `${statements.length} statements`);
  });

  // ---------------------------------------------------------------- data that was there before
  await check("the totals start from the rows that were there", async () => {
    equal(await total("challenge_run"), [2, 136], "rounds");
    equal(await total("challenge_perfect"), [1, 0], "perfect rounds");
    equal(await total("homework_set"), [1, 0], "homework");
    equal(await total("homework_handed_in"), [1, 80], "answers");
    equal(await total("class_started"), [1, 0], "classes");
    equal(await total("class_joined"), [1, 0], "students who joined");
    equal(await total("photo_high"), [1, 6000], "photos");
    equal(await total("photo_failed"), [1, 500], "failed photos");
    equal(await total("narration_requested"), [3, 0], "narration");
  });
  await check("no stored diagram names its photo any more", async () => {
    for (const table of ["ai_jobs", "diagrams", "assignments", "classrooms"]) {
      const row = await one(`select count(*)::int as n, count(*) filter (where doc::text like '%uploads/%')::int as named, min(doc #>> '{meta,source,kind}') as kind from public.${table} where doc is not null`);
      equal([row.n > 0, row.named, row.kind], [true, 0, "photo"], table);
    }
    equal((await one(`select count(*)::int as n from public.ai_jobs where image_key like 'uploads/%'`)).n, 2, "keys only the server reads");
  });

  // ---------------------------------------------------------------- totals (ADR-065)
  await check("an event counts once and stays when its row goes", async () => {
    const before = [await total("challenge_run"), await total("challenge_perfect"), await total("homework_handed_in")];
    await db.query(`insert into public.challenge_runs (diagram_id, target_kind, error_ratio, score, duration_ms) values ('p', 'vertex', 0, 97, 1000)`);
    await db.query(`insert into public.submissions (assignment_id, student_name, answer, actions, score, feedback, duration_ms) select id, 'Sana', '{}', '[]', 70, '{}', 1000 from public.assignments limit 1`);
    const after = [await total("challenge_run"), await total("challenge_perfect"), await total("homework_handed_in")];
    equal(after, [[before[0][0] + 1, before[0][1] + 97], [before[1][0] + 1, 0], [before[2][0] + 1, before[2][1] + 70]], "after one round and one answer");
    await db.run(`delete from public.challenge_runs; delete from public.assignments`);
    equal([await total("challenge_run"), await total("challenge_perfect"), await total("homework_handed_in")], after, "after the rows are gone");
  });
  await check("a photo counts when its job ends, once and with its cost", async () => {
    const { id } = await one(`insert into public.ai_jobs (requester, image_key) values ('r', 'uploads/x.png') returning id`);
    const [n, cost] = await total("photo_medium");
    await db.query(`update public.ai_jobs set cost_micros = 5755 where id = $1`, [id]);
    await db.query(`update public.ai_jobs set status = 'done', confidence = 'medium' where id = $1`, [id]);
    await db.query(`update public.ai_jobs set updated_at = now() where id = $1`, [id]);
    equal(await total("photo_medium"), [n + 1, cost + 5755], "medium photos");
  });

  // ---------------------------------------------------------------- retention (ADR-023, ADR-066)
  await check("deletion takes what is past its date, more than one round of it, and nothing else", async () => {
    await db.run(`
      delete from public.classrooms; delete from public.submissions; delete from public.ai_jobs; delete from public.usage_counters; delete from public.challenge_runs;
      insert into public.usage_counters (subject, bucket, window_start) select 's' || n, 'b', now() - interval '31 days' from generate_series(1, 1201) n;
      insert into public.usage_counters (subject, bucket, window_start) values ('new', 'b', now() - interval '29 days');
      insert into public.challenge_runs (diagram_id, target_kind, error_ratio, score, duration_ms, created_at)
        values ('p', 'root', 0, 1, 1, now() - interval '366 days'), ('p', 'root', 0, 1, 1, now() - interval '364 days');
      insert into public.ai_jobs (requester, image_key, status, created_at)
        values ('r', 'k', 'failed', now() - interval '8 days'), ('r', 'k', 'failed', now() - interval '6 days'), ('r', 'k', 'done', now() - interval '91 days'), ('r', 'k', 'done', now() - interval '89 days');
      insert into public.submissions (assignment_id, student_name, answer, actions, score, feedback, duration_ms, created_at)
        select id, 'Old', '{}', '[]', 1, '{}', 1, now() - interval '181 days' from public.assignments limit 1;
      insert into public.study_students (class_id, first_name, token_hash, last_seen_at)
        select id, 'Gone', repeat('g', 43), now() - interval '366 days' from public.study_classes limit 1;
      insert into public.feedback (page, rating, created_at) values ('/old', 3, now() - interval '181 days'), ('/new', 4, now() - interval '179 days');
    `);
    await db.query(
      `insert into public.classrooms (owner_id, code, channel, teacher_channel, title, doc, expires_at) values ('a', '100001', $1, $2, 'Old', '{}', now() - interval '3 days'), ('a', '100002', $3, $4, 'New', '{}', now() - interval '1 day')`,
      [HEX(101), HEX(102), HEX(103), HEX(104)],
    );
    const { r } = await one(`select public.cleanup_expired() as r`);
    equal(
      [r.classrooms, r.submissions, r.aiJobs, r.usageCounters, r.studyStudents, r.challengeRuns, r.feedback, r.more],
      [1, 1, 2, 1201, 1, 1, 1, 0],
      "deleted classes, answers, jobs, counters, students, rounds, feedback and the sign for more",
    );
    const left = await one(`select (select count(*) from public.usage_counters)::int as counters, (select count(*) from public.challenge_runs)::int as runs, (select count(*) from public.ai_jobs)::int as jobs, (select count(*) from public.classrooms)::int as classes`);
    equal(left, { counters: 1, runs: 1, jobs: 2, classes: 1 }, "what stays");
  });
  await check("an account takes everything it owns with it", async () => {
    await db.run(`update public.ai_jobs set owner_id = 'a'; delete from auth."user" where id = 'a'`);
    // Only teacher b's profile and draft may be left. A job whose owner is merely cleared counts as left.
    const left = {};
    for (const table of ["teachers", "diagrams", "assignments", "submissions", "classrooms", "classroom_signals", "study_classes", "study_students", "ai_jobs"]) {
      left[table] = (await one(`select count(*)::int as n from public.${table}`)).n;
    }
    equal(left, { teachers: 1, diagrams: 1, assignments: 0, submissions: 0, classrooms: 0, classroom_signals: 0, study_classes: 0, study_students: 0, ai_jobs: 0 }, "rows left");
  });

  // ---------------------------------------------------------------- the Data API (ADR-067)
  await check("a visitor reads published diagrams without their owner", async () => {
    await as(null, async () => {
      equal((await db.query(`select title, status from public.diagrams order by title`)).rows, [{ title: "Public one", status: "published" }], "what a visitor sees");
      await refuses("42501", `select owner_id from public.diagrams`);
      await refuses("42501", `select * from public.diagrams`);
      await refuses("42501", `insert into public.diagrams (title, subject, doc) values ('x', 'math', '{}')`);
      for (const table of [...SERVER_ONLY, "teachers", "assignments", "submissions", "study_classes", "study_students"]) await refuses("42501", `select 1 from public.${table}`);
    });
  });
  await check("a teacher sees and changes only what is theirs", async () => {
    await as("b", async () => {
      equal((await db.query(`select title from public.diagrams order by title`)).rows, [{ title: "Draft of b" }, { title: "Public one" }], "the library of b");
      for (const table of ["assignments", "submissions", "study_classes", "study_students"]) equal((await one(`select count(*)::int as n from public.${table}`)).n, 0, `${table} of someone else`);
      equal((await db.query(`update public.diagrams set title = 'Mine now' where title = 'Public one' returning id`)).rows, [], "changing a diagram of a");
      equal((await db.query(`delete from public.diagrams where title = 'Public one' returning id`)).rows, [], "deleting a diagram of a");
      await refuses("42501", `insert into public.diagrams (owner_id, title, subject, doc) values ('a', 'For a', 'math', '{}')`);
      for (const table of SERVER_ONLY) await refuses("42501", `select 1 from public.${table}`);
      await refuses("42501", `select public.impact_add('challenge_run')`);
      await refuses("42501", `select public.cleanup_expired()`);
    });
  });
  // Unseen 2.0 (5.3): an UPDATE or DELETE the role cannot SELECT matches nothing and says nothing,
  // which hides a broken policy. So a browser role that may change a table must also read it.
  await check("a browser role that may change a table may also read it", async () => {
    const { rows } = await db.query(`
      select c.relname as "table", r.role
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
        cross join (values ('anon'), ('authenticated')) as r (role)
       where n.nspname = 'public' and c.relkind = 'r'
         and (has_any_column_privilege(r.role, c.oid, 'UPDATE') or has_table_privilege(r.role, c.oid, 'DELETE'))
         and not has_any_column_privilege(r.role, c.oid, 'SELECT')
       order by 1, 2`);
    equal(rows, [], "tables a browser may change but not read");
  });
  await check("a change to a row the teacher cannot see leaves it as it was", async () => {
    await as("b", async () => {
      await db.query(`update public.diagrams set title = 'Taken' where title = 'Draft of a'`);
      await db.query(`delete from public.diagrams where title = 'Draft of a'`);
      equal((await db.query(`select title from public.diagrams where title = 'Draft of a'`)).rows, [], "what b sees of a's draft");
    });
    equal((await db.query(`select title from public.diagrams where owner_id = 'a' order by title`)).rows, [{ title: "Draft of a" }, { title: "Public one" }], "a's diagrams after b tried");
  });
  await check("only a teacher's check publishes a diagram, and the database sets the date", async () => {
    await as("b", async () => {
      await refuses("23514", `update public.diagrams set status = 'published' where title = 'Draft of b'`);
      const { rows } = await db.query(`update public.diagrams set status = 'published', verification = 'teacher_verified', updated_at = '2099-01-01' where title = 'Draft of b' returning updated_at = now() as today`);
      equal(rows, [{ today: true }], "last changed");
    });
  });

  // ---------------------------------------------------------------- storage limits (ADR-068)
  await check("one teacher has a limit and the next teacher does not feel it", async () => {
    await db.run(`insert into public.diagrams (owner_id, title, subject, doc) select 'b', 'n' || n, 'math', '{}' from generate_series(2, 500) n`);
    await as("b", () => refuses("UN001", `insert into public.diagrams (title, subject, doc) values ('one too many', 'math', '{}')`));
    await as("a", async () => {
      equal((await db.query(`insert into public.diagrams (title, subject, doc) values ('fine', 'math', '{}') returning title`)).rows, [{ title: "fine" }], "teacher a");
    });
  });
  await check("a full table refuses new rows", async () => {
    await db.run(`
      create table public.probe (id integer, words text);
      insert into public.probe select n, repeat(md5(n::text), 20) from generate_series(1, 150) n;
      create trigger probe_quota before insert on public.probe for each row execute function public.within_quota('64 kB');
    `);
    await refuses("53100", `insert into public.probe values (0, 'x')`);
    equal((await one(`select count(*)::int as n from public.probe where id = 1`)).n, 1, "reading goes on");
  });
  await check("a full table opens again when old rows are gone, but not for a browser", async () => {
    await db.run(`
      create table public.probe (id integer, words text);
      insert into public.probe select n, repeat(md5(n::text), 20) from generate_series(1, 600) n;
      create trigger probe_quota before insert on public.probe for each row execute function public.within_quota('400 kB');
      alter table public.probe enable row level security;
      create policy probe_all on public.probe to authenticated using (true) with check (true);
      grant select, insert on public.probe to authenticated;
      delete from public.probe where id <= 100;
    `);
    await refuses("53100", `insert into public.probe values (0, 'too early')`);
    await db.run(`delete from public.probe where id <= 250`);
    await as("b", () => refuses("53100", `insert into public.probe values (0, 'from a browser')`));
    equal((await db.query(`insert into public.probe values (0, 'x') returning id`)).rows, [{ id: 0 }], "a new row");
  });

  return results;
}

/** Every SQL text the server passes to query(), with the constants in it filled in. */
async function serverStatements() {
  const { default: ts } = await import("typescript");
  const files = readdirSync(SERVER, { recursive: true })
    .map((f) => String(f).replaceAll("\\", "/"))
    // db.ts is the one place that takes any text: it is query() itself.
    .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && f !== "db.ts")
    .sort();
  const found = [];
  for (const file of files) {
    const source = ts.createSourceFile(file, readFileSync(new URL(file, SERVER), "utf8"), ts.ScriptTarget.Latest, true);
    const constants = new Map();
    const calls = [];
    const visit = (node) => {
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) constants.set(node.name.text, node.initializer);
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "query" && node.arguments[0]) calls.push(node);
      ts.forEachChild(node, visit);
    };
    visit(source);
    /** The text of an expression, or null when only a running server knows it. */
    const text = (node) => {
      if (ts.isStringLiteralLike(node)) return node.text;
      if (ts.isIdentifier(node) && constants.has(node.text)) return text(constants.get(node.text));
      if (!ts.isTemplateExpression(node)) return null;
      const parts = node.templateSpans.map((span) => [text(span.expression), span.literal.text]);
      return parts.some(([value]) => value === null) ? null : node.head.text + parts.flat().join("");
    };
    for (const call of calls) {
      found.push({ where: `server/${file}:${source.getLineAndCharacterOfPosition(call.getStart()).line + 1}`, sql: text(call.arguments[0]) });
    }
  }
  return found;
}

/** Two teachers and one row of each kind, as an environment would have before the newest files. */
async function seed(db) {
  await db.run(`
    insert into auth."user" (id) values ('a'), ('b');
    insert into public.teachers (user_id, display_name) values ('a', 'Teacher A'), ('b', 'Teacher B');
    insert into public.challenge_runs (diagram_id, target_kind, error_ratio, score, duration_ms) values ('p', 'vertex', 0, 96, 1000), ('p', 'vertex', 0, 40, 1000);
    insert into public.usage_counters (subject, bucket, window_start, count) values ('s', 'tour_request', now(), 3), ('s', 'ai_job', now(), 9);
  `);
  await db.query(
    `insert into public.diagrams (owner_id, title, subject, doc, status, verification) values ('a', 'Public one', 'math', $1, 'published', 'teacher_verified'), ('a', 'Draft of a', 'math', $1, 'draft', 'draft'), ('b', 'Draft of b', 'math', $1, 'draft', 'draft')`,
    [DOC],
  );
  await db.query(`insert into public.assignments (owner_id, code, title, doc, task) values ('a', 'ABCDEF', 'Homework', $1, '{}')`, [DOC]);
  await db.query(`insert into public.submissions (assignment_id, student_name, answer, actions, score, feedback, duration_ms) select id, 'Ali', '{}', '[]', 80, '{}', 1000 from public.assignments`);
  await db.query(`insert into public.classrooms (owner_id, code, channel, teacher_channel, title, doc) values ('a', '123456', $1, $2, 'Class', $3)`, [HEX(1), HEX(2), DOC]);
  await db.query(`insert into public.classroom_signals (classroom_id, student_name, kind) select id, 'Ali', 'joined' from public.classrooms`);
  await db.query(`insert into public.study_classes (owner_id, code, title) values ('a', 'STUDY2', 'Study class')`);
  await db.query(`insert into public.study_students (class_id, first_name, token_hash) select id, 'Ali', repeat('a', 43) from public.study_classes`);
  await db.query(
    `insert into public.ai_jobs (requester, image_key, status, confidence, doc, cost_micros) values ('r', 'uploads/2026-12-01/a.png', 'done', 'high', $1, 6000), ('r', 'uploads/2026-12-01/b.png', 'failed', null, null, 500)`,
    [DOC],
  );
}

/** Prints the results and tells the shell. */
export function report(results) {
  for (const { name, error } of results) console.log(`${error ? "FAIL" : "ok  "} ${name}${error ? `\n     ${error}` : ""}`);
  const failed = results.filter((r) => r.error).length;
  console.log(failed ? `${failed} of ${results.length} checks failed` : `all ${results.length} checks passed`);
  if (failed) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const url = new URL(process.argv[2] ?? "postgres://postgres:postgres@localhost:5432/postgres");
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) throw new Error(`Only a database on this machine, not ${url.hostname}.`);
  const { default: pg } = await import("pg");
  const client = new pg.Client({ connectionString: url.href });
  await client.connect();
  console.log(`migrations from ${fileURLToPath(FOLDER)}`);
  try {
    report(await checkMigrations({ run: (sql) => client.query(sql), query: (sql, values) => client.query(sql, values) }));
  } finally {
    await client.end();
  }
}
