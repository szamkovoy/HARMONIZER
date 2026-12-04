import type { WidgetLocale } from "./copy";

/** window.HarmonizerWidget.createRecorder, loaded from the existing /widget.js. */
export type ConsultationRecording = {
  blob: Blob;
  contentType: string; // Base MIME type for both draft and signed PUT
  bytes: number;
  duration: number; // Seconds
};

export type CreateConsultationRecorder = (
  host: HTMLElement,
  options: {
    locale: WidgetLocale;
    role: "admin" | "user";
    onBusyChange?: (recordingOrRequestingPermission: boolean) => void;
    onChange: (recording: ConsultationRecording | null) => void;
  },
) => { destroy(): void };
