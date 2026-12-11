import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const auth = vi.hoisted(() => ({ requireAdmin: vi.fn(), createServiceSupabase: vi.fn() }));
vi.mock("../../../../_utils/supabase", () => ({
  ...auth,
  json: (body: unknown, init?: ResponseInit) => Response.json(body, init),
}));
const prepare = vi.hoisted(() => vi.fn());
vi.mock("../../prepareRecording", () => ({ prepareRecording: prepare }));

const id = "688d6109-9750-4745-a197-454041a03ccc";
const original = new Blob(["webm"], { type: "audio/webm" });
const temporary = Buffer.from("aac");
const row = { status: "draft", expires_at: "2099-01-01", question_ready: true, question_path: `${id}/question.webm` };
const firstRead = vi.fn();
const queue = vi.fn();
const storage = {
  info: vi.fn(),
  download: vi.fn(),
  upload: vi.fn(),
  createSignedUrl: vi.fn(),
};

function request() {
  return POST(new Request("https://example.test", { method: "POST" }), { params: Promise.resolve({ id }) });
}

describe("consultation question playback", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    auth.requireAdmin.mockResolvedValue(undefined);
    auth.createServiceSupabase.mockReturnValue({
      from: (table: string) => table === "consultation_file_deletions"
        ? { insert: queue } : { select: () => ({ eq: () => ({ maybeSingle: firstRead }) }) },
      storage: { from: () => storage },
    });
    firstRead.mockResolvedValue({ data: row });
    storage.info.mockResolvedValue({ data: { size: original.size, contentType: original.type } });
    storage.download.mockResolvedValue({ data: original });
    prepare.mockResolvedValue(temporary);
    queue.mockResolvedValue({});
    storage.upload.mockResolvedValue({});
    storage.createSignedUrl.mockResolvedValue({ data: { signedUrl: "https://example.test/playback" } });
  });

  it("uses the private original and queues the temporary copy before uploading it", async () => {
    const res = await request();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ url: "https://example.test/playback" });
    expect(storage.download).toHaveBeenCalledWith(row.question_path);
    const { path, due_at } = queue.mock.calls[0][0];
    expect(path).toMatch(new RegExp(`^${id}/question-playback/[a-f0-9-]+\\.m4a$`));
    expect(Date.parse(due_at) - Date.now()).toBeLessThanOrEqual(1_800_000);
    expect(queue).toHaveBeenCalledBefore(storage.upload);
    expect(storage.upload).toHaveBeenCalledWith(path, temporary, expect.objectContaining({ upsert: false }));
    expect(storage.createSignedUrl).toHaveBeenCalledWith(path, expect.any(Number));
  });

  it("stops if expiration removed the original while conversion was running", async () => {
    firstRead.mockResolvedValueOnce({ data: row }).mockResolvedValueOnce({ data: { status: "expired" } });
    expect((await request()).status).toBe(404);
    expect(queue).not.toHaveBeenCalled();
    expect(storage.upload).not.toHaveBeenCalled();
  });

  it("does not fetch private audio for a failed admin authorization", async () => {
    auth.requireAdmin.mockRejectedValue(new Response(null, { status: 401 }));
    expect((await request()).status).toBe(401);
    expect(storage.download).not.toHaveBeenCalled();
  });
});
