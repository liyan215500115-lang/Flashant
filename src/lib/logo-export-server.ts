import "server-only";
import { overlayLogo } from "@/lib/overlay-logo";
import type { LogoOverlaySettings } from "@/lib/logo-overlay";

export interface LogoExportItem {
  id: string;
  clean: Buffer;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** STORE-method zip. Names are UTF-8. Directory entries use a trailing slash. */
export function zipStore(files: { name: string; data: Buffer }[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name, "utf8");
    const crc = crc32(file.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(file.data.length, 18);
    local.writeUInt32LE(file.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    const record = Buffer.concat([local, name, file.data]);
    locals.push(record);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(file.data.length, 20);
    central.writeUInt32LE(file.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(Buffer.concat([central, name]));
    offset += record.length;
  }
  const centralDir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralDir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralDir, end]);
}

function fileName(id: string): string {
  return `flashant-${id.slice(0, 8)}.png`;
}

/**
 * Build a download body. The clean buffers are copied into the archive;
 * nothing here writes back to image records.
 * "both" uses two folders: 原文件/ and 带logo/.
 */
export async function buildLogoPackage(input: {
  choice: "logo" | "both";
  items: LogoExportItem[];
  logo: Buffer;
  settings: Pick<LogoOverlaySettings, "corner" | "size" | "lightPad">;
}): Promise<{ body: Buffer; contentType: string; filename: string }> {
  const composited = await Promise.all(input.items.map(async (item) => ({
    id: item.id,
    png: await overlayLogo(item.clean, input.logo, {
      corner: input.settings.corner,
      size: input.settings.size,
      lightPad: input.settings.lightPad,
    }),
  })));

  if (input.choice === "logo" && composited.length === 1) {
    return {
      body: composited[0].png,
      contentType: "image/png",
      filename: fileName(composited[0].id).replace(/\.png$/, "-logo.png"),
    };
  }

  const files: { name: string; data: Buffer }[] = [];
  if (input.choice === "both") {
    files.push({ name: "原文件/", data: Buffer.alloc(0) });
    for (const item of input.items) {
      files.push({ name: `原文件/${fileName(item.id)}`, data: item.clean });
    }
  }
  files.push({ name: "带logo/", data: Buffer.alloc(0) });
  for (const item of composited) {
    files.push({ name: `带logo/${fileName(item.id)}`, data: item.png });
  }
  return {
    body: zipStore(files),
    contentType: "application/zip",
    filename: input.choice === "both" ? "flashant-original-and-logo.zip" : "flashant-logo.zip",
  };
}
