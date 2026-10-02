import { createHash } from "node:crypto";
import { deflateSync } from "node:zlib";

export const SYNTHETIC_ENTITLEMENT_MEDIA_MIME_TYPE = "image/png" as const;
export const SYNTHETIC_ENTITLEMENT_MEDIA_TYPE = "PHOTO" as const;
export const SYNTHETIC_ENTITLEMENT_MEDIA_SHA256 =
  "9d42104d76b578ee0d969e71a1546fde536e156905ec6110450f6c626278de78";
export const SYNTHETIC_ENTITLEMENT_MEDIA_PROVENANCE =
  "Deterministic 2x2 checkerboard pixels generated in memory for isolated entitlement tests; no external input or assets.";

function crc32(bytes: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBytes = Buffer.from(type, "ascii");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBytes, data])), 0);
  return Buffer.concat([length, typeBytes, data, crc]);
}

const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(2, 0);
ihdr.writeUInt32BE(2, 4);
ihdr[8] = 8; // 8 bits per channel
ihdr[9] = 6; // RGBA

// Each scanline starts with filter type 0; alternating solid pixels form a tiny checker.
const rawPixels = Buffer.from([
  0, 28, 46, 64, 255, 232, 196, 128, 255,
  0, 232, 196, 128, 255, 28, 46, 64, 255,
]);
const generatedPng = Buffer.concat([
  signature,
  pngChunk("IHDR", ihdr),
  pngChunk("IDAT", deflateSync(rawPixels, { level: 9 })),
  pngChunk("IEND", Buffer.alloc(0)),
]);

export const SYNTHETIC_ENTITLEMENT_MEDIA_CHECKSUM = createHash("sha256")
  .update(generatedPng)
  .digest("hex");

export function createSyntheticEntitlementMedia(): {
  bytes: Buffer;
  mimeType: typeof SYNTHETIC_ENTITLEMENT_MEDIA_MIME_TYPE;
  mediaType: typeof SYNTHETIC_ENTITLEMENT_MEDIA_TYPE;
  sha256: string;
} {
  return {
    bytes: Buffer.from(generatedPng),
    mimeType: SYNTHETIC_ENTITLEMENT_MEDIA_MIME_TYPE,
    mediaType: SYNTHETIC_ENTITLEMENT_MEDIA_TYPE,
    sha256: SYNTHETIC_ENTITLEMENT_MEDIA_CHECKSUM,
  };
}