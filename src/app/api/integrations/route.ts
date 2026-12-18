import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getIntegrationConfig, setSetting } from "@/lib/db";

const UpdateConfigSchema = z.object({
  excelItemId: z.string().max(200).optional(),
  excelSheetName: z.string().max(100).optional(),
  evolutionUrl: z.string().max(300).optional(),
  evolutionInstance: z.string().max(100).optional(),
  whatsappAllowedNumber: z.string().max(40).optional(),
});

export async function GET() {
  return NextResponse.json({ config: getIntegrationConfig() });
}

export async function PUT(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = UpdateConfigSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Configuração inválida" },
        { status: 400 }
      );
    }

    const {
      excelItemId,
      excelSheetName,
      evolutionUrl,
      evolutionInstance,
      whatsappAllowedNumber,
    } = parsed.data;

    if (excelItemId !== undefined) setSetting("excel_item_id", excelItemId.trim());
    if (excelSheetName !== undefined)
      setSetting("excel_sheet_name", excelSheetName.trim() || "Financas");
    if (evolutionUrl !== undefined)
      setSetting("evolution_url", evolutionUrl.trim());
    if (evolutionInstance !== undefined)
      setSetting("evolution_instance", evolutionInstance.trim());
    if (whatsappAllowedNumber !== undefined)
      setSetting("whatsapp_allowed_number", whatsappAllowedNumber.trim());

    return NextResponse.json({ config: getIntegrationConfig() });
  } catch {
    return NextResponse.json(
      { error: "Erro ao salvar configurações" },
      { status: 500 }
    );
  }
}
