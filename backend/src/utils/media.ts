import { Request } from "express";

export function audioFile(req: Request) {
  const bytes = req.body;
  if (!Buffer.isBuffer(bytes) || bytes.length < 12) return null;
  const header = bytes.toString("latin1", 0, 12);
  const wav = header.startsWith("RIFF") && header.endsWith("WAVE");
  const mp3 = header.startsWith("ID3") || (bytes[0] === 255 && (bytes[1]! & 0xe0) === 0xe0);
  if (wav && req.is("audio/wav")) return { mimeType: "audio/wav", data: bytes.toString("base64") };
  if (mp3 && req.is("audio/mpeg")) return { mimeType: "audio/mpeg", data: bytes.toString("base64") };
  return null;
}

export function receiptFile(req: Request) {
  const bytes = req.body;
  if (!Buffer.isBuffer(bytes) || bytes.length < 12) return null;
  const header = bytes.toString("hex", 0, 8);
  if (req.is("image/png") && header === "89504e470d0a1a0a") {
    return { mimeType: "image/png", data: bytes.toString("base64") };
  }
  if (req.is("image/jpeg") && header.startsWith("ffd8ff")) {
    return { mimeType: "image/jpeg", data: bytes.toString("base64") };
  }
  return null;
}
