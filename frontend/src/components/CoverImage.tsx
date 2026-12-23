import { cn } from '../lib/utils';

interface CoverImageProps {
  src: string;
  alt: string;
  className?: string;
}

/**
 * Displays a cover image inside a fixed aspect container without cropping:
 * a blurred copy fills the frame behind the full `object-contain` image.
 */
export function CoverImage({ src, alt, className }: CoverImageProps) {
  return (
    <div className={cn('relative overflow-hidden bg-muted/40', className)}>
      <img
        src={src}
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full scale-110 select-none object-cover opacity-45 blur-xl"
      />
      <img
        src={src}
        alt={alt}
        className="relative h-full w-full object-contain"
      />
    </div>
  );
}
