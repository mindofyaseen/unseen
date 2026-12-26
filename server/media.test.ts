import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const send = vi.fn();
vi.mock("./aws", () => ({ s3Client: () => ({ send }), mediaBucket: () => "bucket" }));
const { UploadKey, deleteImages, readImage } = await import("./media");

const KEY = "uploads/2026-12-23/0b6f2c1e-1111-4222-8333-444455556666.png";
const stored = (extra: object = {}) => ({ ContentType: "image/png", ContentLength: 3, Body: { transformToByteArray: vi.fn(async () => new Uint8Array([1, 2, 3])) }, ...extra });
const fault = (status: number) => Object.assign(new Error("s3"), { $metadata: { httpStatusCode: status } });

beforeEach(() => void send.mockReset());

describe("photos", () => {
  it("take only the keys we issued", () => {
    expect(UploadKey.safeParse(KEY).success).toBe(true);
    for (const bad of ["speech/x.mp3", `../${KEY}`, KEY.replace(".png", ".svg"), `${KEY}/..`]) expect(UploadKey.safeParse(bad).success, bad).toBe(false);
  });

  it("are read with one request", async () => {
    send.mockResolvedValue(stored());
    expect(await readImage(KEY)).toEqual({ bytes: new Uint8Array([1, 2, 3]), format: "png", sha256: "039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81" });
    expect(send).toHaveBeenCalledOnce();
  });

  it("are missing only when S3 says so: an outage stays an outage", async () => {
    send.mockRejectedValueOnce(fault(404));
    await expect(readImage(KEY)).rejects.toMatchObject({ status: 404, code: "image_not_found" });
    send.mockRejectedValueOnce(fault(503));
    await expect(readImage(KEY)).rejects.toMatchObject({ message: "s3" });
  });

  it("are not read into memory when the type or the size is wrong", async () => {
    for (const extra of [{ ContentType: "text/html" }, { ContentLength: 9_000_000 }]) {
      const object = stored(extra);
      send.mockResolvedValueOnce(object);
      await expect(readImage(KEY)).rejects.toMatchObject({ code: "image_not_found" });
      expect(object.Body.transformToByteArray).not.toHaveBeenCalled();
    }
  });

  it("are deleted in one request, and a failure does not stop the caller", async () => {
    send.mockResolvedValueOnce({});
    await deleteImages([KEY, KEY, "speech/x.mp3"]);
    expect(send.mock.calls[0]![0].input.Delete.Objects).toEqual([{ Key: KEY }]);
    await deleteImages([]);
    expect(send).toHaveBeenCalledOnce();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    send.mockRejectedValueOnce(fault(500));
    await expect(deleteImages([KEY])).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });
});
