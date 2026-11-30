import GLightbox from 'glightbox';
import { useEffect } from 'preact/hooks';

type GalleryLightbox = {
  destroy: () => void;
};

interface Props {
  galleryId: string;
  fullDescription?: boolean;
}

export default function GalleryLightboxIsland({ galleryId, fullDescription }: Props) {
  useEffect(() => {
    const gallery = document.getElementById(galleryId);
    if (!gallery) return;

    const lightbox = GLightbox({
      selector: `#${CSS.escape(galleryId)} a.glightbox`,
      touchNavigation: true,
      loop: true,
      zoomable: true,
      openEffect: 'zoom',
      closeEffect: 'fade',
      slideEffect: 'slide',
      ...(fullDescription ? { moreLength: 0 } : {}),
    }) as GalleryLightbox;

    return () => {
      lightbox.destroy();
    };
  }, [galleryId, fullDescription]);

  return null;
}
