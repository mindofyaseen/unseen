import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const query = vi.fn().mockResolvedValue({ rows: [] });
vi.mock("./db", () => ({ query }));
const { cleanComment, cleanPage, saveFeedback } = await import("./feedback");

describe("feedback notes keep nothing that names the sender", () => {
  it("takes out email addresses and phone numbers", () => {
    expect(cleanComment("Write to sara.k@school.edu.pk or call +92 300 1234567, thanks")).toBe("Write to [email removed] or call [number removed], thanks");
  });
  it("keeps numbers that are maths, and trims long notes", () => {
    expect(cleanComment("The vertex 2, -1 was said twice")).toBe("The vertex 2, -1 was said twice");
    expect(cleanComment("a".repeat(1500))).toHaveLength(1000);
  });
  it("keeps only a path of this site", () => {
    expect(cleanPage("/v2/lab?preset=x#top")).toBe("/v2/lab");
    expect(cleanPage("https://evil.example/x")).toBe("/");
    expect(cleanPage("/learn/g9-math")).toBe("/learn/g9-math");
  });
});

describe("saving a note", () => {
  it("stores the cleaned page, rating, comment and screen reader answer only", async () => {
    await saveFeedback({ page: "/help?x=1", rating: 4, comment: "Mail me at a@b.co", screenReader: true });
    expect(query).toHaveBeenCalledWith(expect.stringContaining("insert into public.feedback"), ["/help", 4, "Mail me at [email removed]", true]);
  });
});
