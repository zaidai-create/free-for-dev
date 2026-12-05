import Image from "next/image";
import lockupInk from "@/assets/brand/lockup-ink.png";
import lockupWhite from "@/assets/brand/lockup-white.png";
import mark from "@/assets/brand/mark.png";
import wordmarkWhite from "@/assets/brand/wordmark-white.png";

// The Financey logo is the owner's own artwork: the folded-ribbon F, the wordmark with its rising
// arrow, and the tagline. Its green was turned to the app's blue and its black background removed
// (scripts/recolor_logo.py); the shapes and letters are unchanged.

/** The F on its own. Size it by height, for example h-10 w-auto. */
export function LogoMark({ className = "h-10 w-auto" }: { className?: string }) {
  return <Image src={mark} alt="" className={`shrink-0 ${className}`} />;
}

/** The F and the wordmark in white, for the navy sidebar and the phone's top bar. */
export function SidebarBrand() {
  return (
    <span className="flex items-center gap-3">
      <LogoMark className="h-10 w-auto" />
      <Image src={wordmarkWhite} alt="Financey" className="h-9 w-auto" />
    </span>
  );
}

/** The whole logo with its tagline, for the sign-in page: dark letters in light mode, white in dark. */
export function BrandLockup() {
  const alt = "Financey: Automate, Manage, Grow";
  return (
    // A wrapper of its own, so a column layout around it cannot stretch the image.
    <div className="flex">
      <Image src={lockupInk} alt={alt} preload className="h-16 w-auto max-w-full object-contain object-left lg:h-20 dark:hidden" />
      <Image src={lockupWhite} alt={alt} preload className="hidden h-16 w-auto max-w-full object-contain object-left lg:h-20 dark:block" />
    </div>
  );
}
