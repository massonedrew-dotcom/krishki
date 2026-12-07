"use client";

import Image, { type ImageProps } from "next/image";
import { createContext, useContext, type ReactNode } from "react";
import { photoKey, type PhotoOverride } from "@/lib/content/photos";
import type { Img } from "@/lib/site";

type PhotoState = { photos: Record<string, PhotoOverride>; isPreview: boolean };

const PhotoContext = createContext<PhotoState>({ photos: {}, isPreview: false });

/** Hands the photos replaced in the admin to every picture under it, server and client components alike. */
export function PhotoProvider({ photos, isPreview, children }: PhotoState & { children: ReactNode }) {
  return <PhotoContext.Provider value={{ photos, isPreview }}>{children}</PhotoContext.Provider>;
}

/** The picture as the site shows it now: the uploaded replacement if there is one, else the built-in file. */
export function useSiteImg(img: Img): Img {
  const replaced = useContext(PhotoContext).photos[photoKey(img.src)];
  return replaced ? { ...img, ...replaced } : img;
}

type Props = Omit<ImageProps, "src"> & { src: string };

/** next/image for a picture the owner can replace. In the admin preview it is also clickable. */
export function SiteImage({ src, alt, width, height, fill, ...rest }: Props) {
  const { photos, isPreview } = useContext(PhotoContext);
  const key = photoKey(src);
  const replaced = photos[key];
  const size = fill ? { fill } : { width: replaced?.width ?? width, height: replaced?.height ?? height };
  return <Image {...rest} {...size} src={replaced?.src ?? src} alt={alt} {...(isPreview ? { "data-edit-key": key } : {})} />;
}
