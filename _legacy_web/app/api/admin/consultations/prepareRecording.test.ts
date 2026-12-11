import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import ffmpeg from "ffmpeg-static";
import { prepareRecording } from "./prepareRecording";

describe("portable consultation audio", () => {
  it.each([
    ["audio/webm", "libopus", "webm", ["-live", "1"]],
    ["audio/mp4", "aac", "mp4", ["-movflags", "frag_keyframe+empty_moov"]],
    ["audio/ogg", "libopus", "ogg", []],
  ] as const)("makes a seekable AAC recording from %s", async (type, codec, format, extra) => {
    const source = execFileSync(ffmpeg!, ["-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=1",
      "-c:a", codec, ...extra, "-f", format, "pipe:1"]);
    const output = await prepareRecording(Uint8Array.from(source).buffer, type);
    expect(output).not.toBeNull();
    const pcm = execFileSync(ffmpeg!, ["-v", "error", "-c:a", "aac", "-i", "pipe:0",
      "-ss", "0.5", "-ac", "1", "-f", "s16le", "pipe:1"], { input: output! });
    expect(pcm.length).toBeGreaterThan(30_000);
    expect(pcm.length).toBeLessThan(55_000);
    expect(output!.indexOf("moov")).toBeLessThan(output!.indexOf("mdat"));
  });

  it("rejects a falsely labelled file", async () => {
    expect(await prepareRecording(new ArrayBuffer(16), "audio/webm")).toBeNull();
  });
});
