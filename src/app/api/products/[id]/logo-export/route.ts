import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { fetchImageBuffer } from "@/lib/overlay-logo";
import { buildLogoPackage } from "@/lib/logo-export-server";
import { resolvePublishImageSource } from "@/lib/publish-image";
import { getSignedGetUrl } from "@/lib/s3";
import {
  activeBrandLogo,
  canUseLogoOverlay,
  parseLogoOverlay,
} from "@/lib/logo-overlay";

async function readableUrl(
  image: { url?: string | null; s3Key?: string | null; createdAt?: Date | string | null },
  origin: string,
): Promise<string | null> {
  const resolved = resolvePublishImageSource(
    {
      url: image.url,
      s3Key: image.s3Key,
      createdAt: image.createdAt instanceof Date ? image.createdAt.toISOString() : image.createdAt,
    },
    { origin, publicBaseUrl: process.env.S3_PUBLIC_URL },
  );
  if (resolved.kind === "url") return resolved.url;
  if (resolved.kind === "owned") {
    try {
      return await getSignedGetUrl(resolved.key, 300);
    } catch {
      return null;
    }
  }
  return null;
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const body = await req.json().catch(() => null) as { choice?: string; imageIds?: string[] } | null;
  if (!body || (body.choice !== "logo" && body.choice !== "both") || !Array.isArray(body.imageIds) || body.imageIds.length === 0) {
    return NextResponse.json({ error: "choice and imageIds are required" }, { status: 400 });
  }

  const project = await db.imageProject.findUnique({
    where: { id },
    include: {
      productImages: true,
      generatedImages: true,
    },
  });
  if (!project || project.userId !== session.user.id) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const presets = await db.brandPreset.findMany({ where: { userId: session.user.id } });
  const settings = parseLogoOverlay(project.logoOverlay, project.brandPresetId);
  const logoPreset = activeBrandLogo(presets, settings.brandPresetId);
  if (!logoPreset?.logoUrl || !canUseLogoOverlay(true, "FREE")) {
    return NextResponse.json({ error: "Logo required" }, { status: 400 });
  }

  const origin = new URL(req.url).origin;
  const wanted = new Set(body.imageIds);
  const images = [
    ...project.generatedImages
      .filter((image) => image.status === "SUCCEEDED" && wanted.has(image.id))
      .map((image) => ({ id: image.id, url: image.url, s3Key: image.s3Key, createdAt: image.createdAt })),
    ...project.productImages
      .filter((image) => wanted.has(image.id))
      .map((image) => ({ id: image.id, url: image.originalUrl, s3Key: image.s3Key, createdAt: image.createdAt })),
  ];
  if (images.length === 0) return NextResponse.json({ error: "No images" }, { status: 400 });

  const items = [];
  for (const image of images) {
    const url = await readableUrl(image, origin);
    if (!url) return NextResponse.json({ error: "Image unavailable" }, { status: 422 });
    items.push({ id: image.id, clean: await fetchImageBuffer(url) });
  }

  const logoUrl = new URL(logoPreset.logoUrl, origin).href;
  const logo = await fetchImageBuffer(logoUrl);
  const packed = await buildLogoPackage({
    choice: body.choice,
    items,
    logo,
    settings,
  });

  return new NextResponse(new Uint8Array(packed.body), {
    status: 200,
    headers: {
      "Content-Type": packed.contentType,
      "Content-Disposition": `attachment; filename="${packed.filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
