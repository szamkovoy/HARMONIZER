export const audioExtensions = { "audio/mp4": "m4a", "audio/webm": "webm", "audio/ogg": "ogg" } as const;
export type AudioType = keyof typeof audioExtensions;

export function matchesContainer(data: Uint8Array, type: AudioType) {
  const magic = (offset: number, ...bytes: number[]) => bytes.every((b, i) => data[offset + i] === b);
  switch (type) {
    case "audio/mp4": return magic(4, 0x66, 0x74, 0x79, 0x70);
    case "audio/ogg": return magic(0, 0x4f, 0x67, 0x67, 0x53);
    case "audio/webm": return magic(0, 0x1a, 0x45, 0xdf, 0xa3);
  }
}
