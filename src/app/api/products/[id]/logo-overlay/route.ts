import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  LOGO_CORNERS,
  LOGO_EXPORT_CHOICES,
  LOGO_SIZES,
  type LogoExportChoice,
  type LogoOverlaySettings,
} from "@/lib/logo-overlay";

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const project = await db.imageProject.findUnique({
    where: { id },
    include: {
      productImages: { select: { id: true } },
      generatedImages: { select: { id: true } },
    },
  });
  if (!project || project.userId !== session.user.id) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const body = await req.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid overlay" }, { status: 400 });
  }

  const corner = body.corner;
  const size = body.size;
  if (typeof corner !== "string" || !(LOGO_CORNERS as readonly string[]).includes(corner)) {
    return NextResponse.json({ error: "Invalid corner" }, { status: 400 });
  }
  if (typeof size !== "string" || !(LOGO_SIZES as readonly string[]).includes(size)) {
    return NextResponse.json({ error: "Invalid size" }, { status: 400 });
  }

  let brandPresetId: string | null = null;
  if (body.brandPresetId != null) {
    if (typeof body.brandPresetId !== "string") {
      return NextResponse.json({ error: "Invalid brand preset" }, { status: 400 });
    }
    const preset = await db.brandPreset.findUnique({ where: { id: body.brandPresetId } });
    if (!preset || preset.userId !== session.user.id) {
      return NextResponse.json({ error: "Invalid brand preset" }, { status: 400 });
    }
    brandPresetId = preset.id;
  }

  const known = new Set([
    ...project.productImages.map((image) => image.id),
    ...project.generatedImages.map((image) => image.id),
  ]);
  const imageIds = Array.isArray(body.imageIds)
    ? body.imageIds.filter((imageId): imageId is string => typeof imageId === "string" && known.has(imageId))
    : null;

  let lastExportChoice: LogoExportChoice | null = null;
  if (body.lastExportChoice != null) {
    if (typeof body.lastExportChoice !== "string" || !(LOGO_EXPORT_CHOICES as readonly string[]).includes(body.lastExportChoice)) {
      return NextResponse.json({ error: "Invalid export choice" }, { status: 400 });
    }
    lastExportChoice = body.lastExportChoice as LogoExportChoice;
  }

  const logoOverlay: LogoOverlaySettings = {
    brandPresetId,
    corner: corner as LogoOverlaySettings["corner"],
    size: size as LogoOverlaySettings["size"],
    lightPad: body.lightPad === true,
    imageIds,
    lastExportChoice,
  };

  await db.imageProject.update({
    where: { id },
    data: { logoOverlay: logoOverlay as unknown as Prisma.InputJsonValue },
  });

  return NextResponse.json({ logoOverlay });
}
