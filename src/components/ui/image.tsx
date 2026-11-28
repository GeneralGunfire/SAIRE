import { cn } from '@/lib/utils'

type Props = Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src' | 'alt'> & {
  src: string
  alt: string
  /** Fill the positioned parent (like CSS background-size: cover when used with object-cover). */
  fill?: boolean
  priority?: boolean
  /** Accepted for compatibility with the old Next.js props; ignored. */
  quality?: number
}

/** A plain <img> with sensible loading behaviour: eager when `priority`, lazy otherwise. */
export default function Image({ src, alt, fill, priority, quality: _quality, className, style, ...rest }: Props) {
  return (
    <img
      {...rest}
      src={src}
      alt={alt}
      loading={priority ? 'eager' : 'lazy'}
      decoding='async'
      {...(priority ? ({ fetchpriority: 'high' } as object) : {})}
      className={cn(fill && 'absolute inset-0 h-full w-full', className)}
      style={style}
    />
  )
}
