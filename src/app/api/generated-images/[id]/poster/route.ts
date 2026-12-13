import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasS3Config, readObjectBuffer, uploadBuffer } from "@/lib/s3";
import { isOwnedStorageKey } from "@/lib/stored-image";
import { composePoster } from "@/lib/poster/compose";
import {
  normalizePosterCopy,
  posterFailureCode,
  posterHasType,
  posterShotEligible,
  type PosterTemplateChoice,
} from "@/lib/poster/copy";
import { posterMarketFromLanguage } from "@/lib/poster/options";
import {
  layersFromPosterFields,
  posterCopyFromSellingLayers,
  resolveSellingPointLanguage,
  type SellingPointLayers,
} from "@/lib/generate/selling-point-copy";
import { renderSellingPointPlate } from "@/lib/generate/selling-point-plate";
import { writeSellingPointLayersFromImage } from "@/lib/generate/selling-point-vision";
import type { Prisma } from "@prisma/client";

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

/**
 * Redraw type on the stored detail image.
 * Starts from the unlettered source kept on that same row.
 * Does not call the image model and does not create a second poster.
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const body = asRecord(await req.json().catch(() => null));
    let copy = normalizePosterCopy(body.copy);
    const template: PosterTemplateChoice = body.template === "A" || body.template === "B" || body.template === "C"
      ? body.template
      : "auto";
    const sellingLanguage = resolveSellingPointLanguage({
      targetLanguage: typeof body.targetLanguage === "string" ? body.targetLanguage : null,
      interfaceLanguage: typeof body.interfaceLanguage === "string" ? body.interfaceLanguage : null,
    });
    const market = posterMarketFromLanguage(sellingLanguage);

    const image = await db.generatedImage.findUnique({
      where: { id },
      include: { project: { select: { userId: true, title: true } } },
    });
    if (!image?.project || image.project.userId !== session.user.id) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    let source: {
      id: string;
      imageProjectId: string;
      s3Key: string;
      generationMeta: unknown;
    } = image;
    const ownMeta = asRecord(image.generationMeta);
    if (ownMeta.posterRole === "poster" && typeof ownMeta.posterSourceId === "string") {
      const original = await db.generatedImage.findUnique({ where: { id: ownMeta.posterSourceId } });
      if (!original || original.imageProjectId !== image.imageProjectId) {
        return NextResponse.json({ error: "poster_source_unavailable" }, { status: 409 });
      }
      source = original;
    }

    const sourceMeta = asRecord(source.generationMeta);
    const shotKey = typeof sourceMeta.detailKey === "string" ? sourceMeta.detailKey : undefined;
    if (!posterShotEligible(shotKey)) {
      return NextResponse.json({ error: "poster_ineligible" }, { status: 400 });
    }
    const cleanKey = typeof sourceMeta.cleanKey === "string" ? sourceMeta.cleanKey : "";
    const readableKey = isOwnedStorageKey(cleanKey)
      ? cleanKey
      : (sourceMeta.unlettered === true && isOwnedStorageKey(source.s3Key) ? source.s3Key : "");
    if (!readableKey || !hasS3Config()) {
      return NextResponse.json({ error: "poster_source_unavailable" }, { status: 409 });
    }

    const file = await readObjectBuffer(readableKey);
    let generatedCopy = false;
    let sellingLayers: SellingPointLayers | null = null;
    if (shotKey === "selling_points") {
      sellingLayers = layersFromPosterFields({ copy });
      if (!sellingLayers && !posterHasType(copy)) {
        generatedCopy = true;
        sellingLayers = await writeSellingPointLayersFromImage({
          image: file.buffer,
          language: sellingLanguage,
          productTitle: image.project.title ?? "",
        });
        if (!sellingLayers) {
          sellingLayers = await writeSellingPointLayersFromImage({
            image: file.buffer,
            language: sellingLanguage,
            productTitle: image.project.title ?? "",
          });
        }
      }
      if (!sellingLayers) {
        return NextResponse.json({ error: "selling_point_copy_unqualified" }, { status: 422 });
      }
    } else if (!posterHasType(copy)) {
      generatedCopy = true;
      const layers = await writeSellingPointLayersFromImage({
        image: file.buffer,
        language: sellingLanguage,
        productTitle: image.project.title ?? "",
      }) ?? await writeSellingPointLayersFromImage({
        image: file.buffer,
        language: sellingLanguage,
        productTitle: image.project.title ?? "",
      });
      if (!layers) {
        return NextResponse.json({ error: "selling_point_copy_unqualified" }, { status: 422 });
      }
      copy = posterCopyFromSellingLayers(layers);
    }

    let renderedBuffer: Buffer;
    let renderedTemplate = template === "auto" ? "A" : template;
    let renderedFallback: string | null = null;
    try {
      if (shotKey === "selling_points" && sellingLayers) {
        const plate = await renderSellingPointPlate(file.buffer, sellingLayers, sellingLanguage);
        renderedBuffer = plate.buffer;
        renderedTemplate = "A";
      } else {
        const rendered = await composePoster(file.buffer, { template, market, copy, shotKey });
        if (!rendered) {
          return NextResponse.json({ error: "poster_overlay_failed" }, { status: 422 });
        }
        renderedBuffer = rendered.buffer;
        renderedTemplate = rendered.template;
        renderedFallback = rendered.fallback;
      }
    } catch (error) {
      return NextResponse.json({ error: posterFailureCode(error) }, { status: 422 });
    }

    const uploaded = await uploadBuffer(renderedBuffer, "image/png", "generated/");
    const nextMeta: Record<string, unknown> = {
      ...sourceMeta,
      lettered: true,
      unlettered: false,
      market,
      template: renderedTemplate,
      requestedTemplate: template,
      fallback: renderedFallback,
      copy,
      generatedCopy,
      cleanKey: readableKey,
    };
    delete nextMeta.posterRole;
    delete nextMeta.posterSourceId;
    if (sellingLayers) nextMeta.sellingPointLayers = sellingLayers;
    await db.generatedImage.update({
      where: { id: source.id },
      data: {
        url: uploaded.publicUrl,
        s3Key: uploaded.s3Key,
        status: "SUCCEEDED",
        errorMessage: null,
        completedAt: new Date(),
        generationMeta: nextMeta as unknown as Prisma.InputJsonValue,
      },
    });
    return NextResponse.json({
      image: {
        id: source.id,
        url: uploaded.publicUrl,
        lettered: true,
        market,
        template: renderedTemplate,
        fallback: renderedFallback,
      },
    });
  } catch (error) {
    return NextResponse.json({ error: posterFailureCode(error) }, { status: 422 });
  }
}
