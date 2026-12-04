import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpeg from "ffmpeg-static";
import { matchesContainer, type AudioType } from "../../_utils/consultationAudio";

const inputFormats: Record<AudioType, string> = { "audio/mp4": "mov", "audio/webm": "matroska", "audio/ogg": "ogg" };

// MediaRecorder files may have no seek index, and Opus support varies across
// browsers. Publish a seekable AAC/M4A once, when an administrator sends it.
export async function prepareRecording(input: ArrayBuffer, type: AudioType): Promise<Buffer | null> {
  const bytes = Buffer.from(input);
  if (!matchesContainer(bytes, type)) return null;
  const executable = ffmpeg;
  if (!executable) throw new Error("Audio conversion unavailable");
  const directory = await mkdtemp(join(tmpdir(), "hz-consultation-"));
  const source = join(directory, "input");
  const output = join(directory, "answer.m4a");
  try {
    await writeFile(source, bytes);
    const produced = await new Promise<boolean>((resolve, reject) => {
      const child = spawn(executable, [
        "-v", "error", "-xerror", "-protocol_whitelist", "file", "-f", inputFormats[type],
        ...(type === "audio/mp4" ? ["-enable_drefs", "0"] : []), "-i", source,
        "-map", "0:a:0", "-vn", "-sn", "-dn", "-map_metadata", "-1", "-t", "1800",
        "-ac", "1", "-c:a", "aac", "-b:a", "64k", "-movflags", "+faststart", output,
      ], { stdio: "ignore", timeout: 36_000, killSignal: "SIGKILL" });
      child.on("error", reject);
      child.on("close", code => resolve(code === 0));
    });
    if (!produced) return null;
    const recording = await readFile(output);
    return recording.length > 1024 && matchesContainer(recording, "audio/mp4") ? recording : null;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
