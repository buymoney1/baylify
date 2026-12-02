import { readFile } from "node:fs/promises";
import { NextResponse } from "next/server";

// Files are served at runtime from the local dataset folder. The dataset is
// mounted at the project root: exercises-dataset-main/exercises-dataset-main/{images,videos}
// Strings are concatenated (not path.join) so the bundler does not try to trace
// the whole dataset as static assets.
const DATASET_ROOT = `${process.cwd()}/exercises-dataset-main/exercises-dataset-main`;

const CONTENT_TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".mp4": "video/mp4",
};

const ALLOWED_DIRS = new Set(["images", "videos"]);
const SAFE_NAME = /^[A-Za-z0-9._-]+$/;
const SAFE_DIR = /^[a-z]+$/;

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const { path: segments } = await params;

  if (!segments || segments.length !== 2) {
    return new NextResponse("Not found", { status: 404 });
  }

  const [dir, file] = segments;
  if (!ALLOWED_DIRS.has(dir) || !SAFE_DIR.test(dir)) {
    return new NextResponse("Forbidden", { status: 403 });
  }
  if (!SAFE_NAME.test(file) || file.includes("..") || dir.includes("..")) {
    return new NextResponse("Forbidden", { status: 403 });
  }

  const absolute = `${DATASET_ROOT}/${dir}/${file}`;

  try {
    const data = await readFile(absolute);
    const ext = file.slice(file.lastIndexOf(".")).toLowerCase();
    const contentType = CONTENT_TYPES[ext] ?? "application/octet-stream";
    return new NextResponse(new Uint8Array(data), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
}
