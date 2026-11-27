"use client";

import { cx } from "@/lib/cx";
import type { Img } from "@/lib/site";
import { SiteImage, useSiteImg } from "./site-image";

type Props = {
  img: Img;
  alt: string;
  sizes: string;
  className?: string;
  /** Aspect ratio of the frame, e.g. "4 / 3", or "fill" to stretch to the parent. Defaults to the image's own. */
  ratio?: string;
  card?: boolean;
  priority?: boolean;
  parallax?: boolean;
  /** Fit the picture inside the frame instead of cropping (packshots). Cutout images always fit. */
  contain?: boolean;
  imgClassName?: string;
};

/** Rounded media frame around next/image. Parallax is applied by the GSAP engine on [data-parallax]. */
export function Photo({ img, alt, sizes, className, ratio, card, priority, parallax, contain, imgClassName }: Props) {
  const shown = useSiteImg(img);
  return (
    <div
      className={cx("frame", card && "frame--card", ratio === "fill" && "frame--fill", className)}
      style={ratio === "fill" ? undefined : { aspectRatio: ratio ?? `${shown.width} / ${shown.height}` }}
      data-parallax-wrap={parallax ? "" : undefined}
    >
      <SiteImage
        src={img.src}
        width={img.width}
        height={img.height}
        alt={alt}
        sizes={sizes}
        priority={priority}
        className={cx((contain || img.cutout) && "!object-contain", img.cutout && "p-[6%]", imgClassName)}
        data-parallax={parallax ? "0.1" : undefined}
      />
    </div>
  );
}
