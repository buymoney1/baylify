"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { destroySession, getSessionUserId } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { toEnglishDigits } from "@/lib/format";

export async function logout() {
  await destroySession();
  redirect("/login");
}

export type MetricState = { ok: boolean; error?: string } | null;

export async function addBodyMetric(
  _prev: MetricState,
  formData: FormData,
): Promise<MetricState> {
  const userId = await getSessionUserId();
  if (!userId) {
    return { ok: false, error: "برای ثبت اندازه‌گیری ابتدا وارد حساب شوید." };
  }

  const weight = Number(
    toEnglishDigits(String(formData.get("weightKg") ?? ""))
      .replace(",", ".")
      .trim(),
  );
  if (!Number.isFinite(weight) || weight < 20 || weight > 400) {
    return { ok: false, error: "وزن معتبر وارد کنید (بین ۲۰ تا ۴۰۰ کیلوگرم)." };
  }

  const bodyFatRaw = toEnglishDigits(
    String(formData.get("bodyFatPercent") ?? ""),
  )
    .replace(",", ".")
    .trim();
  const bodyFat = bodyFatRaw ? Number(bodyFatRaw) : null;

  try {
    await prisma.bodyMetric.create({
      data: {
        userId,
        weightKg: weight,
        bodyFatPercent:
          bodyFat !== null && Number.isFinite(bodyFat) ? bodyFat : null,
      },
    });
    revalidatePath("/");
    return { ok: true };
  } catch (error) {
    console.error("addBodyMetric failed", error);
    return { ok: false, error: "ثبت اندازه‌گیری ناموفق بود. دوباره تلاش کنید." };
  }
}
