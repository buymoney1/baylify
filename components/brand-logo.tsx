import Image from "next/image";

/**
 * Canonical Varzam brand mark. Renders the shared `/logo.png` in a rounded
 * badge so every header (home, app shell, login, exercise library) shows the
 * same logo instead of the old dumbbell glyph.
 */
export function BrandLogo({
  size = 40,
  className = "",
  rounded = "rounded-2xl",
}: {
  size?: number;
  className?: string;
  rounded?: string;
}) {
  return (
    <span
      className={`relative grid shrink-0 place-items-center overflow-hidden bg-brand-soft ${rounded} ${className}`}
      style={{ width: size, height: size }}
    >
      <Image
        src="/logo.png"
        alt="Varzam"
        width={size}
        height={size}
        className="size-full object-contain"
        priority
      />
    </span>
  );
}
