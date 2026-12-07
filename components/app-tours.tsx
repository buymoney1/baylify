"use client";

import { SpotlightTour, type TourStep } from "@/components/spotlight-tour";

/**
 * Page-specific first-time tours. Each targets `[data-tour="..."]` anchors that
 * are added to the relevant sections. They auto-show once per device and can be
 * replayed from the Profile page (see `replayAllTours`).
 */

const HOME_STEPS: TourStep[] = [
  {
    target: "[data-tour='home-stats']",
    title: "خلاصهٔ هفته‌ات",
    body: "اینجا تعداد جلسات این هفته، روزهای استمرار، حجم تمرین و رکوردهای شخصی‌ات را یک‌جا می‌بینی.",
  },
  {
    target: "[data-tour='home-weekly']",
    title: "فعالیت هفتگی",
    body: "وضعیت روزهای هفته را دنبال کن؛ روزهای انجام‌شده، امروز و روزهای پیش‌رو با رنگ مشخص‌اند.",
  },
  {
    target: "[data-tour='home-program']",
    title: "پیشرفت برنامه",
    body: "درصد پیشرفت برنامهٔ فعال و جلسات باقی‌مانده را ببین و با یک لمس وارد برنامه شو.",
  },
];

const PROGRAM_STEPS: TourStep[] = [
  {
    target: "[data-tour='program-overview']",
    title: "نمای کلی برنامه",
    body: "اسپلیت، روزهای تمرین و وضعیت هر جلسه اینجاست. روی هر روز بزن تا حرکات و ست‌ها را ببینی.",
  },
];

const WORKOUT_STEPS: TourStep[] = [
  {
    target: "[data-tour='workout-progress']",
    title: "پیشرفت جلسه",
    body: "این نوار پیشرفت بر اساس ست‌های برنامه‌ریزی‌شده به‌روز می‌شود و با هر ست ثبت‌شده دقیق‌تر جلو می‌رود.",
  },
];

const PROFILE_STEPS: TourStep[] = [
  {
    target: "[data-tour='profile-edit']",
    title: "ویرایش اطلاعات و برنامه",
    body: "هر بخش از اطلاعاتت را می‌توانی تغییر دهی؛ پس از ذخیره، امکان ساخت مجدد برنامهٔ اختصاصی فعال می‌شود.",
  },
  {
    target: "[data-tour='profile-affiliate']",
    title: "همکاری در فروش",
    body: "با معرفی Varzam به دوستانت، از فروش اشتراک تا ۷۰٪ سهم درآمد کسب می‌کنی. برای شروع درخواست همکاری بده.",
  },
];

export function HomeTour() {
  return <SpotlightTour steps={HOME_STEPS} storageKey="bylify:tour:home" />;
}
export function ProgramTour() {
  return <SpotlightTour steps={PROGRAM_STEPS} storageKey="bylify:tour:program" />;
}
export function WorkoutTour() {
  return <SpotlightTour steps={WORKOUT_STEPS} storageKey="bylify:tour:workout" />;
}
export function ProfileTour() {
  return <SpotlightTour steps={PROFILE_STEPS} storageKey="bylify:tour:profile" />;
}
