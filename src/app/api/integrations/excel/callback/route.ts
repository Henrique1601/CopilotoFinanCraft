import { NextRequest, NextResponse } from "next/server";
import { exchangeMicrosoftCode } from "@/lib/excel";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const error = request.nextUrl.searchParams.get("error");
  const origin = request.nextUrl.origin;

  if (error || !code) {
    const desc =
      request.nextUrl.searchParams.get("error_description") || error || "no_code";
    return NextResponse.redirect(
      `${origin}/?excel=error&msg=${encodeURIComponent(desc)}`
    );
  }

  try {
    await exchangeMicrosoftCode(code, origin);
    return NextResponse.redirect(`${origin}/?excel=connected`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "oauth_exchange_failed";
    return NextResponse.redirect(
      `${origin}/?excel=error&msg=${encodeURIComponent(msg)}`
    );
  }
}
