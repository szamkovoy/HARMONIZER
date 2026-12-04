import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const jobs = vi.hoisted(() => ({ runWidgetMail: vi.fn(), cleanConsultationContent: vi.fn() }));
vi.mock("../../account/consultationJobs", () => jobs);
vi.mock("../../_utils/supabase", () => ({
  createServiceSupabase: () => ({}),
  json: Response.json,
}));

function tick(secret?: string) {
  return POST(new Request("https://harmonizer.test/api/cron/consultations", {
    method: "POST", headers: secret ? { "x-cron-secret": secret } : {},
  }));
}

describe("consultation scheduler", () => {
  beforeEach(() => {
    vi.stubEnv("CRON_SECRET", "test-secret");
    jobs.runWidgetMail.mockResolvedValue(1);
    jobs.cleanConsultationContent.mockResolvedValue({ expired: 1, removed: 2 });
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); });
  it("does not claim jobs for unauthorized requests", async () => {
    expect((await tick()).status).toBe(401);
    expect(jobs.runWidgetMail).not.toHaveBeenCalled();
    expect(jobs.cleanConsultationContent).not.toHaveBeenCalled();
  });
  it("still runs cleanup if mailing fails", async () => {
    jobs.runWidgetMail.mockRejectedValueOnce(new Error("test"));
    const result = await tick("test-secret");
    expect(result.status).toBe(503);
    expect(await result.json()).toMatchObject({ mail: null, cleanup: { expired: 1, removed: 2 } });
  });
});
