import { useRef, useState } from 'react'

import { Link } from 'react-router-dom'

import Image from '@/components/ui/image'
import { motion, useReducedMotion, useScroll, useTransform, type MotionValue } from 'motion/react'
import { MenuIcon, XIcon } from 'lucide-react'

import { Logo } from '@/components/brand/logo'

type NavigationSection = {
  title: string
  href: string
}

// In-page anchors for now; swap for real routes once those pages exist
const navigationData: NavigationSection[] = [
  { title: 'Home', href: '#' },
  { title: 'What we examine', href: '#examine' },
  { title: 'Research', href: '#research' },
  { title: 'Method', href: '#method' },
  { title: 'Read', href: '/read' }
]

const buttonClass =
  'bg-primary text-primary-foreground hover:bg-primary/80 inline-flex h-9 shrink-0 items-center justify-center rounded-lg px-4 text-sm font-medium whitespace-nowrap transition-all active:translate-y-px'

const outlineButtonClass =
  'border-border bg-card text-foreground hover:bg-muted inline-flex h-9 shrink-0 items-center justify-center rounded-lg border px-4 text-sm font-medium whitespace-nowrap transition-all active:translate-y-px'

const Header = ({ navigationData }: { navigationData: NavigationSection[] }) => {
  const [open, setOpen] = useState(false)

  return (
    <header className='bg-background sticky top-0 z-50 h-16 border-b'>
      <div className='mx-auto flex h-full max-w-7xl items-center justify-between gap-6 px-4 sm:px-6 lg:px-8'>
        <a href='#' aria-label='SAIRE home'>
          <Logo className='h-6' priority />
        </a>

        <nav className='flex max-md:hidden'>
          {navigationData.map(item => (
            item.href.startsWith('/') ? (
              <Link key={item.title} to={item.href} className='text-muted-foreground hover:text-primary px-3 py-1.5 text-base font-medium transition-colors'>
                {item.title}
              </Link>
            ) : (
              <a
                key={item.title}
                href={item.href}
                className='text-muted-foreground hover:text-primary px-3 py-1.5 text-base font-medium transition-colors'
              >
                {item.title}
              </a>
            )
          ))}
        </nav>

        <Link to='/login' className={`${buttonClass} max-md:hidden`}>
          Login
        </Link>

        <div className='relative flex gap-4 md:hidden'>
          <Link to='/login' className={buttonClass}>
            Login
          </Link>
          <button
            type='button'
            aria-expanded={open}
            onClick={() => setOpen(v => !v)}
            className='border-border bg-background hover:bg-muted inline-flex size-9 items-center justify-center rounded-lg border'
          >
            {open ? <XIcon className='size-4' /> : <MenuIcon className='size-4' />}
            <span className='sr-only'>Menu</span>
          </button>

          {open && (
            <div className='bg-popover text-popover-foreground absolute top-full right-0 mt-2 w-56 rounded-lg border p-1 shadow-md'>
              {navigationData.map(item => (
                item.href.startsWith('/') ? (
                  <Link key={item.title} to={item.href} onClick={() => setOpen(false)} className='hover:bg-accent block rounded-md px-2 py-1.5 text-sm'>
                    {item.title}
                  </Link>
                ) : (
                  <a
                    key={item.title}
                    href={item.href}
                    onClick={() => setOpen(false)}
                    className='hover:bg-accent block rounded-md px-2 py-1.5 text-sm'
                  >
                    {item.title}
                  </a>
                )
              ))}
            </div>
          )}
        </div>
      </div>
    </header>
  )
}

type Frame = {
  src: string
  alt: string
  className: string // width / height / visibility per breakpoint
  position: string // object-position focal point
  lift: number // scroll-linked parallax distance in px
  delay: number
  /** Visible on every screen size, so worth fetching straight away. The rest load lazily (two are hidden on phones). */
  priority?: boolean
}

// Four frames of differing sizes, bottom-aligned, forming the image row under the text.
const frames: Frame[] = [
  {
    src: '/images/society.webp',
    alt: 'A crowd of South Africans gathered together, photographed in black and white',
    className: 'h-52 w-[38%] sm:h-64 sm:w-[24%] lg:h-80',
    position: '50% 40%',
    lift: 40,
    delay: 0,
    priority: true
  },
  {
    src: '/images/urban.webp',
    alt: 'The Johannesburg skyline at golden hour',
    className: 'h-72 w-[58%] sm:h-80 sm:w-[34%] lg:h-[26rem]',
    position: '35% 55%',
    lift: 90,
    delay: 0.1,
    priority: true
  },
  {
    src: '/images/infrastructure.webp',
    alt: 'The painted Orlando cooling towers in Soweto',
    className: 'hidden h-72 sm:block sm:w-[26%] lg:h-96',
    position: '50% 45%',
    lift: 60,
    delay: 0.2
  },
  {
    src: '/images/governance.webp',
    alt: 'The South African flag flying against an overcast sky',
    className: 'hidden h-56 sm:block sm:w-[16%] lg:h-72',
    position: '60% 62%',
    lift: 30,
    delay: 0.3
  }
]

const ImageFrame = ({ frame, progress, reduce }: { frame: Frame; progress: MotionValue<number>; reduce: boolean }) => {
  const y = useTransform(progress, [0, 1], [0, reduce ? 0 : -frame.lift])

  return (
    <motion.div
      style={{ y }}
      initial={reduce ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.8, delay: frame.delay, ease: [0.22, 1, 0.36, 1] }}
      className={`relative shrink-0 overflow-hidden rounded-[2rem] ${frame.className}`}
    >
      <Image
        src={frame.src}
        alt={frame.alt}
        fill
        sizes='(max-width: 640px) 60vw, 34vw'
        className='object-cover'
        style={{ objectPosition: frame.position }}
        priority={frame.priority}
      />
    </motion.div>
  )
}

const HeroSection = () => {
  const ref = useRef<HTMLElement>(null)
  const reduce = useReducedMotion() ?? false
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] })

  return (
    <section
      ref={ref}
      className='flex min-h-[calc(100dvh-4rem)] flex-1 flex-col justify-between gap-12 overflow-x-hidden pt-8 pb-10 sm:gap-16 sm:pt-16 sm:pb-14 lg:gap-24 lg:pt-24 lg:pb-16'
    >
      <div className='mx-auto flex max-w-7xl flex-col items-center gap-8 px-4 text-center sm:px-6 lg:px-8'>
        <motion.h1
          initial={reduce ? false : { opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.1 }}
          className='text-3xl leading-[1.29167] font-bold tracking-tight text-balance sm:text-4xl lg:text-5xl'
        >
          Understanding South Africa
          <br />
          <span className='relative'>
            beyond
            <svg
              width='223'
              height='12'
              viewBox='0 0 223 12'
              fill='none'
              xmlns='http://www.w3.org/2000/svg'
              aria-hidden='true'
              className='absolute inset-x-0 bottom-0 w-full translate-y-1/2 max-sm:hidden'
            >
              <path
                d='M1.11716 10.428C39.7835 4.97282 75.9074 2.70494 114.894 1.98894C143.706 1.45983 175.684 0.313587 204.212 3.31596C209.925 3.60546 215.144 4.59884 221.535 5.74551'
                stroke='url(#hero-section-01-underline)'
                strokeWidth='2'
                strokeLinecap='round'
              />
              <defs>
                <linearGradient
                  id='hero-section-01-underline'
                  x1='18.8541'
                  y1='3.72033'
                  x2='42.6487'
                  y2='66.6308'
                  gradientUnits='userSpaceOnUse'
                >
                  <stop stopColor='var(--primary)' />
                  <stop offset='1' stopColor='var(--muted-foreground)' />
                </linearGradient>
              </defs>
            </svg>
          </span>{' '}
          the headlines.
        </motion.h1>

        <motion.p
          initial={reduce ? false : { opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.2 }}
          className='text-muted-foreground max-w-xl text-balance'
        >
          Independent research, investigative examination and evidence-based analysis of the issues shaping South
          Africa.
        </motion.p>

        <motion.div
          initial={reduce ? false : { opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.3 }}
          className='flex flex-wrap items-center justify-center gap-3'
        >
          <a href='#research' className={buttonClass}>
            Explore our research
          </a>
          <a href='#method' className={outlineButtonClass}>
            How we work
          </a>
        </motion.div>
      </div>

      <div className='mx-auto flex w-full max-w-[120rem] items-end justify-center gap-3 px-3 sm:gap-4 sm:px-4 lg:gap-5'>
        {frames.map(frame => (
          <ImageFrame key={frame.src} frame={frame} progress={scrollYProgress} reduce={reduce} />
        ))}
      </div>
    </section>
  )
}

export default function HeroSection01({ children }: { children?: React.ReactNode }) {
  return (
    <div className='bg-background text-foreground'>
      <Header navigationData={navigationData} />
      <main className='flex flex-col'>
        <HeroSection />
        {children}
      </main>
    </div>
  )
}
