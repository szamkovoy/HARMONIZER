import { widgetPreflight } from "../../widget/widgetServer";
import { intake } from "../intake";

export const runtime = "nodejs";
export const OPTIONS = widgetPreflight;
export function POST(req: Request) {
  return intake(req, "confirm");
}
