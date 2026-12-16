import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import YetAnotherLightbox from "yet-another-react-lightbox";
import { usePictureUrl } from "@/shared/api";

import type { LightboxProps } from "./lightbox";

export function LightboxView({ images, index, onClose }: LightboxProps): ReactElement {
  const { t } = useTranslation();
  const resolve = usePictureUrl();
  return (
    <YetAnotherLightbox
      open={index !== undefined}
      index={index ?? 0}
      close={onClose}
      slides={images.map((image) => ({ ...image, src: resolve(image.src) }))}
      carousel={{ finite: images.length < 3 }}
      controller={{ closeOnBackdropClick: true }}
      className="admigo-lightbox"
      labels={{
        Lightbox: t(($) => $.gallery.lightbox),
        "Photo gallery": t(($) => $.gallery.carousel),
        Slide: t(($) => $.gallery.slide),
        Carousel: t(($) => $.gallery.carousel),
        "{index} of {total}": t(($) => $.gallery.slideLabel, {
          index: "{index}",
          total: "{total}",
        }),
        Previous: t(($) => $.gallery.previous),
        Next: t(($) => $.gallery.next),
        Close: t(($) => $.gallery.close),
      }}
    />
  );
}
