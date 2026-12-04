import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { intake } from "./intake";
import { resumeToken } from "../_utils/consultationTokens";

const db = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn(), storage: { from: vi.fn() } }));
vi.mock("../_utils/supabase", () => ({createServiceSupabase: () => db}));
const id = "440f3623-b158-424e-a887-6fc0aa698454";
const widgetId = "df617f82-535a-4be6-ae64-b6707cb512ff";
const baseRow = {id, widget_id:widgetId, status:"draft", expires_at:"2099-01-01",
  question_path:id+"/question.webm", question_mime:"audio/webm", question_bytes:400, question_ready:false};
const file = {contentType:"audio/webm",size:400};
function chain<T>(value:T) {
  const builder = {
    select: vi.fn(() => builder), eq: vi.fn(() => builder), gt: vi.fn(() => builder),
    update: vi.fn(() => builder), maybeSingle: vi.fn(async () => ({ data:value, error:null })),
  };
  return builder;
}
function post(action:"confirm"|"resume", values:Record<string,unknown> = {}) {
  const body = JSON.stringify({id,token:resumeToken(id),...values});
  return intake(new Request("https://example.test/api/consultations/"+action,{method:"POST",body}),action);
}
describe("saved consultation audio", () => {
  beforeEach(() => {
    vi.stubEnv("ACCOUNT_CABINET_SECRET","test");
    db.storage.from.mockReturnValue({
      info: async () => ({data:file}),
      createSignedUrl: async () => ({data:{signedUrl:"https://example.test/storage"}}),
    });
  });
  afterEach(() => {vi.unstubAllEnvs();vi.unstubAllGlobals();vi.resetAllMocks();});
  it("only enables checkout after the uploaded file and its container match",async () => {
    const row = chain(baseRow), updated = chain({id});
    db.from.mockReturnValueOnce(row).mockReturnValueOnce(updated);
    const get = vi.fn(async () => new Response(Uint8Array.from([26,69,223,163,0,0,0,0]), {status:206}));
    vi.stubGlobal("fetch",get);
    expect((await post("confirm")).status).toBe(200);
    expect(get).toHaveBeenCalledWith("https://example.test/storage",expect.objectContaining({headers:{Range:"bytes=0-15"}}));
    expect(updated.update).toHaveBeenCalledWith({question_ready:true});
  });
  it("rejects a mismatched upload before the question becomes payable",async () => {
    db.from.mockReturnValueOnce(chain(baseRow));
    vi.stubGlobal("fetch",vi.fn(async () => new Response("wrong container",{status:206})));
    expect((await post("confirm")).status).toBe(422);
    expect(db.from).toHaveBeenCalledTimes(1);
  });
  it("survives a lost confirmation without rereading the file",async () => {
    db.from.mockReturnValueOnce(chain({...baseRow,question_ready:true}));
    expect((await post("confirm")).status).toBe(200);
    expect(db.storage.from).not.toHaveBeenCalled();
  });
  it("never exposes caller details using another widget or a paid link",async () => {
    db.from.mockReturnValueOnce(chain({...baseRow,question_ready:true,buyer_email:"test@example.org"}));
    expect((await post("resume",{widgetId:id})).status).toBe(404);
    db.from.mockReturnValueOnce(chain({...baseRow,status:"paid",expires_at:null}));
    expect((await post("resume",{widgetId})).status).toBe(410);
  });
});
