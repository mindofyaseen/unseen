import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const query = vi.fn();
vi.mock("./db", () => ({ query }));
const endClasses = vi.fn();
vi.mock("./classroom", () => ({ endClasses }));
const deleteImages = vi.fn();
vi.mock("./media", () => ({ deleteImages }));
const deleteUser = vi.fn();
vi.mock("@aws-amplifygen3/auth-js/server", () => ({ createServerAdmin: () => ({ deleteUser }) }));
const { deleteAccount, exportMyData } = await import("./privacy");

beforeEach(() => {
  for (const f of [query, endClasses, deleteImages, deleteUser]) f.mockReset();
  query.mockResolvedValue({ rows: [] });
  deleteUser.mockResolvedValue({ error: null });
});

describe("the data of an account", () => {
  it("is exported with everything students sent to it, and only for its owner", async () => {
    const data = await exportMyData("u1");
    expect(Object.keys(data)).toEqual(expect.arrayContaining(["teacher", "diagrams", "assignments", "submissions", "classrooms", "classroomSignals", "photoJobs", "studyClasses", "studyStudents", "studyMastery", "studyTests", "studyTestAttempts", "studyTestAnswers"]));
    for (const [sql, values] of query.mock.calls) {
      expect(sql).toMatch(/(owner_id|user_id) = \$1/);
      expect(values).toEqual(["u1"]);
    }
    const all = query.mock.calls.map(([sql]) => sql as string);
    expect(all.find((sql) => sql.includes("public.submissions"))).toContain("s.actions");
    expect(all.join("\n")).not.toMatch(/token_hash|requester|image_key|channel/);
  });

  it("is deleted with the live class, the photos and the counters, and the account last", async () => {
    query.mockImplementation(async (sql: string) => ({ rows: sql.includes("ai_jobs") ? [{ image_key: "k1" }, { image_key: "k2" }] : [] }));
    await deleteAccount("u1");
    expect(endClasses).toHaveBeenCalledWith("u1");
    expect(deleteImages).toHaveBeenCalledWith(["k1", "k2"]);
    expect(query).toHaveBeenCalledWith(expect.stringContaining("usage_counters"), ["user:u1"]);
    const last = deleteUser.mock.invocationCallOrder[0]!;
    for (const f of [endClasses, deleteImages, query]) for (const order of f.mock.invocationCallOrder) expect(order).toBeLessThan(last);
  });

  it("says so when the account could not be deleted", async () => {
    deleteUser.mockResolvedValue({ error: new Error("down") });
    await expect(deleteAccount("u1")).rejects.toMatchObject({ status: 503, code: "delete_failed" });
  });
});
