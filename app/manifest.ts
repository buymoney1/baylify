import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Varzam — تمرین، پیشرفت، قدرت",
    short_name: "Varzam",
    description:
      "اپلیکیشن حرفه‌ای مدیریت تمرین و پیشرفت ورزشی؛ بدنسازی و کلستنیکس در یک مسیر روشن.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    dir: "rtl",
    lang: "fa",
    background_color: "#f7f9f7",
    theme_color: "#167a5b",
    icons: [
      { src: "/logo.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/logo.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/logo.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
