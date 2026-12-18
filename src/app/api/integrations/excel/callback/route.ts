import { NextRequest, NextResponse } from "next/server";
import { exchangeMicrosoftCode } from "@/lib/excel";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const error = request.nextUrl.searchParams.get("error");
  const origin = request.nextUrl.origin;

  if (error || !code) {
    return NextResponse.redirect(`${origin}/?excel=error`);
  }

  try {
    await exchangeMicrosoftCode(code, origin);
    return NextResponse.redirect(`${origin}/?excel=connected`);
  } catch {
    return NextResponse.redirect(`${origin}/?excel=error`);
  }
}
