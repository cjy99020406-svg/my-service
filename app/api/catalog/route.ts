import { NextResponse } from "next/server";
import { loadCatalog, saveCatalog } from "../../lib/catalog";
import { validateCatalog } from "../../app/data";

// 품목·발주처·발주 묶음 목록 API (service-prd.md Phase 5)
// GET → { catalog, version }
// PUT { catalog, version } → 저장 후 { catalog, version } / 다른 기기에서 먼저 바뀌었으면 409

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json(await loadCatalog());
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "품목 목록을 불러오지 못했어요." }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  const body = await req.json().catch(() => null);
  const version = body?.version;
  if (!Number.isInteger(version)) return NextResponse.json({ error: "요청 형식이 올바르지 않아요." }, { status: 400 });
  const checked = validateCatalog(body?.catalog);
  if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: 400 });
  try {
    const saved = await saveCatalog(checked.catalog, version);
    if (!saved) {
      return NextResponse.json(
        { error: "다른 기기에서 먼저 바뀌었어요. 새로고침한 뒤 다시 고쳐 주세요.", ...(await loadCatalog()) },
        { status: 409 },
      );
    }
    return NextResponse.json(saved);
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "저장하지 못했어요. 잠시 후 다시 시도해 주세요." }, { status: 500 });
  }
}
