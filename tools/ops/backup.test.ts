import { describe, expect, it } from "vitest";
import {
  backupFileName,
  checksumLine,
  drillScript,
  formatCounts,
  isInside,
  parseArgs,
  parseChecksum,
  parseRowCounts,
  redact,
  sha256,
  verifyChecksum,
} from "./backup-lib.mjs";

describe("where a backup may go", () => {
  it("refuses the repository and anything inside it", () => {
    expect(isInside("/work/unseen", "/work/unseen", "linux")).toBe(true);
    expect(isInside("/work/unseen/backups", "/work/unseen", "linux")).toBe(true);
    expect(isInside("/work/unseen/../unseen/x", "/work/unseen", "linux")).toBe(true);
  });

  it("allows a folder next to it or elsewhere", () => {
    expect(isInside("/work/unseen-backups", "/work/unseen", "linux")).toBe(false);
    expect(isInside("/secure/backups", "/work/unseen", "linux")).toBe(false);
    expect(isInside("/work", "/work/unseen", "linux")).toBe(false);
  });

  it("ignores case on Windows only", () => {
    if (process.platform !== "win32") return;
    expect(isInside("C:\\Users\\Me\\UNSEEN\\x", "c:\\users\\me\\unseen", "win32")).toBe(true);
    expect(isInside("D:\\backups", "C:\\users\\me\\unseen", "win32")).toBe(false);
  });
});

describe("the file name", () => {
  it("names the environment and the UTC minute", () => {
    expect(backupFileName("production", new Date("2026-12-29T07:05:59Z"))).toBe("unseen-production-20261229T0705Z.sql");
    expect(backupFileName("preview", new Date("2027-01-01T23:59:00+05:00"))).toBe("unseen-preview-20270101T1859Z.sql");
  });

  it("refuses an unknown environment", () => {
    expect(() => backupFileName("staging")).toThrow(/preview or production/);
  });
});

describe("the checksum", () => {
  const hex = sha256("rows");

  it("is written as sha256sum writes it and read back", () => {
    const line = checksumLine(hex, "/x/unseen-preview-20261229T0705Z.sql");
    expect(line).toBe(`${hex}  unseen-preview-20261229T0705Z.sql\n`);
    expect(parseChecksum(line)).toBe(hex);
    expect(verifyChecksum(hex, line)).toEqual({ ok: true, expected: hex });
  });

  it("fails for another file, an empty sidecar or junk", () => {
    expect(verifyChecksum(sha256("other"), checksumLine(hex, "a.sql")).ok).toBe(false);
    expect(verifyChecksum(hex, "").ok).toBe(false);
    expect(verifyChecksum(hex, "not a checksum").expected).toBeNull();
  });
});

describe("the row counts", () => {
  it("reads the last counting result of --all-results", () => {
    const out = JSON.stringify([
      { result: 1, command: "BEGIN" },
      { result: 2, columns: ["set_config"], rows: [{ set_config: "" }], rowCount: 1 },
      { result: 3, columns: ["table_name", "row_count"], rows: [{ table_name: "ai_jobs", row_count: "12" }, { table_name: "feedback", row_count: "0" }], rowCount: 2 },
      { result: 4, command: "ROLLBACK" },
    ]);
    expect(parseRowCounts(out)).toEqual([
      { table: "ai_jobs", rows: 12 },
      { table: "feedback", rows: 0 },
    ]);
  });

  it("reads a bare array of rows and gives nothing for no tables", () => {
    expect(parseRowCounts(JSON.stringify([{ table_name: "a", row_count: "3" }]))).toEqual([{ table: "a", rows: 3 }]);
    expect(parseRowCounts("[]")).toEqual([]);
    expect(parseRowCounts(JSON.stringify([{ result: 1, command: "BEGIN" }]))).toEqual([]);
  });

  it("prints a table", () => {
    expect(formatCounts([{ table: "ai_jobs", rows: 12 }])).toBe("table    rows\n-------  ----\nai_jobs  12");
  });
});

describe("the drill script", () => {
  it("loads the rows inside a transaction that is always rolled back", () => {
    const s = drillScript("COPY public.feedback (id) FROM stdin;\n1\n\\.\n");
    expect(s.startsWith("begin;")).toBe(true);
    expect(s.trimEnd().endsWith("rollback;")).toBe(true);
    expect(s).toContain("COPY public.feedback");
    expect(s.indexOf("truncate")).toBeLessThan(s.indexOf("COPY public.feedback"));
  });

  it("refuses a backup that commits on its own", () => {
    expect(() => drillScript("COPY x FROM stdin;\n\\.\nCOMMIT;\n")).toThrow(/ends a transaction/);
  });
});

describe("secrets never reach the terminal", () => {
  it("hides connection strings and passwords", () => {
    const text = redact('failed: postgresql://amplify_admin:s3cret@host:5432/amplify password=abc "token": "xyz"');
    expect(text).not.toMatch(/s3cret|abc|xyz/);
    expect(text).toContain("postgres://[hidden]");
  });
});

describe("arguments", () => {
  it("reads known names and refuses others or a missing value", () => {
    expect(parseArgs(["--env", "production", "--out", "D:/b"], ["env", "out"])).toEqual({ env: "production", out: "D:/b" });
    expect(() => parseArgs(["--evn", "x"], ["env"])).toThrow(/Unknown/);
    expect(() => parseArgs(["--out"], ["out"])).toThrow(/needs a value/);
  });
});
