import "server-only";

import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { createUploadUrl, hasS3Config } from "@/lib/s3";
import { serverT } from "@/lib/server-t";
import { PRODUCT_UPLOAD_KIND } from "@/lib/upload-kind";
import {
  BRAND_LOGO_UPLOAD_PREFIX,
  productUploadPrefix,
  storeUploadedImage,
} from "@/lib/store-uploaded-image";

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!hasS3Config()) {
    return NextResponse.json({ mode: "local" });
  }

  const { searchParams } = new URL(req.url);
  const fileName = searchParams.get("fileName") ?? "image.png";
  const mimeType = searchParams.get("mimeType") ?? "image/png";

  const allowedTypes = ["image/png", "image/jpeg", "image/webp", "image/jpg"];
  if (!allowedTypes.includes(mimeType)) {
    return NextResponse.json(
      { error: `MIME type "${mimeType}" not allowed` },
      { status: 400 }
    );
  }

  try {
    const { uploadUrl, s3Key, publicUrl } = await createUploadUrl(
      fileName,
      mimeType
    );
    return NextResponse.json({ mode: "s3", uploadUrl, s3Key, publicUrl });
  } catch (error) {
    return NextResponse.json(
      {
        error: "s3_error",
        message: error instanceof Error ? error.message : "S3 upload URL generation failed",
      },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const formData = await req.formData();
    const file = formData.get("file");
    const kindRaw = formData.get("kind");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: await serverT("error.invalidImage") },
        { status: 400 }
      );
    }

    // Omitted kind keeps the logo path. Product images, accessories, avatars,
    // and manual edits send PRODUCT_UPLOAD_KIND and keep the products/ key prefix.
    const kind = typeof kindRaw === "string" ? kindRaw : null;
    let prefix = BRAND_LOGO_UPLOAD_PREFIX;
    if (kind === PRODUCT_UPLOAD_KIND) {
      prefix = productUploadPrefix();
    } else if (kind !== null && kind !== "logo") {
      return NextResponse.json(
        { error: await serverT("error.invalidImage") },
        { status: 400 }
      );
    }

    // Same-origin upload. When S3 is configured this writes with uploadBuffer,
    // so the browser never PUTs to the bucket. Logos return only publicUrl.
    // Product-kind uploads also return s3Key so existing image rows can store it.
    const stored = await storeUploadedImage(file, prefix);
    if (!stored) {
      return NextResponse.json(
        { error: await serverT("error.invalidImage") },
        { status: 400 }
      );
    }

    if (hasS3Config() && kind !== PRODUCT_UPLOAD_KIND) {
      return NextResponse.json({ publicUrl: stored.publicUrl });
    }

    return NextResponse.json({ s3Key: stored.s3Key, publicUrl: stored.publicUrl });
  } catch (error) {
    return NextResponse.json(
      {
        error: "upload_error",
        message: error instanceof Error ? error.message : await serverT("error.fileSaveFailed"),
      },
      { status: 500 }
    );
  }
}
