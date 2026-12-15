import { ApiError } from "./errors";
import { encryptText } from "./crypto";
export function receiptFile(data: unknown) {
  if (data == null || data === "") return null;
  if (typeof data !== "string" || data.length > 4200000)
    throw new ApiError(413, "Use a receipt of at most 3 MiB.");
  const match = data.match(
    /^data:(application\/pdf|image\/jpeg|image\/png);base64,([A-Za-z0-9+/]+=*)$/,
  );
  if (!match) throw new ApiError(422, "Use a PDF, PNG or JPEG file.");
  const file = Buffer.from(match[2], "base64");
  const expected =
    match[1] === "image/png"
      ? "89504e470d0a1a0a"
      : match[1] === "image/jpeg"
        ? "ffd8ff"
        : "255044462d";
  if (
    file.length > 3145728 ||
    file.length < 16 ||
    !file.subarray(0, 8).toString("hex").startsWith(expected)
  )
    throw new ApiError(422, "Invalid receipt format or size.");
  return { type: match[1], encrypted: encryptText(match[2]) };
}
