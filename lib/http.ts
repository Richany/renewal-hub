import { NextResponse } from "next/server";

export async function readJson<T = Record<string, unknown>>(request: Request): Promise<T> {
  if (Number(request.headers.get("content-length") || 0) > 1_048_576) {
    throw new Error("请求内容不能超过 1 MB");
  }
  try {
    return (await request.json()) as T;
  } catch {
    throw new Error("请求内容格式不正确");
  }
}

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function apiError(error: unknown) {
  const message = error instanceof Error ? error.message : "请求失败";
  return NextResponse.json(
    { error: message === "UNAUTHORIZED" ? "请先登录" : message },
    { status: message === "UNAUTHORIZED" ? 401 : 400 },
  );
}
