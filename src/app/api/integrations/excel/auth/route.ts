import { NextRequest, NextResponse } from "next/server";
import { getMicrosoftAuthUrl } from "@/lib/excel";

export async function GET(request: NextRequest) {
  try {
    const authUrl = getMicrosoftAuthUrl(request.nextUrl.origin);
    return NextResponse.redirect(authUrl);
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Erro ao iniciar OAuth Microsoft.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
