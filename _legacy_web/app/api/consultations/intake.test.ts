import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { answerToken, draftId, resumeToken, verifyAnswerToken, verifyResumeToken } from "../_utils/consultationTokens";
import { parseQuestion } from "./intake";

const widget = "1774ee4a-c6c3-4ee3-bc77-d9a4f90121ac";
const request = "f239d352-c9d9-4ad3-9f1d-a6bf8947e542";
describe("private consultation capabilities", () => {
  beforeEach(() => vi.stubEnv("ACCOUNT_CABINET_SECRET", "test-key"));
  afterEach(() => vi.unstubAllEnvs());
  it("reserves the same question across retries without exposing its resume key through its id", () => {
    const id = draftId(widget, request);
    expect(id).toEqual(draftId(widget, request));
    expect(draftId(widget, id)).not.toEqual(id);
    expect(verifyResumeToken(id, resumeToken(id))).toBe(true);
    expect(verifyResumeToken(widget, resumeToken(id))).toBe(false);
  });
  it("keeps payment and listening links independent", () => {
    const answer = answerToken(widget);
    expect(verifyAnswerToken(answer)).toBe(widget);
    expect(verifyAnswerToken(answer + ".extra")).toBeNull();
    expect(verifyAnswerToken(widget + "." + resumeToken(widget))).toBeNull();
    expect(verifyResumeToken(widget, answer.split(".")[1])).toBe(false);
  });
});
describe("consultation question input", () => {
  const voice = { bytes: 800, contentType: "audio/webm;codecs=opus", duration: 900 };
  it("accepts a quarter-hour recording or a written question", () => {
    expect(parseQuestion(voice)).toMatchObject({ mime: "audio/webm", ext: "webm" });
    expect(parseQuestion({text: "  Вопрос  "})).toMatchObject({ text: "Вопрос" });
  });
  it.each([{...voice, duration: 915}, {...voice, bytes: 0}, {...voice, bytes: 17*1024*1024},
    {...voice, contentType: "text/html"}, {...voice, text: "second question"}, {text: " "}, {text: "a".repeat(12001)}])(
    "rejects invalid or ambiguous inputs", (input) => { expect(parseQuestion(input)).toBeNull(); }
  );
});
