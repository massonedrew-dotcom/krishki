import { draftMode } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { getAdmin } from "../session";

const LOCAL_PAGE = /^\/(ru|uz|en)(\/[a-z0-9-]+)*$/;

/** Turns on draft mode for a signed-in admin, then opens the page. The target must be one of our own pages. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const target = request.nextUrl.searchParams.get("path") ?? "";
  if (!LOCAL_PAGE.test(target) || !(await getAdmin())) {
    return NextResponse.json({ error: { code: "forbidden" } }, { status: 403 });
  }
  (await draftMode()).enable();
  return NextResponse.redirect(new URL(target, request.url));
}
