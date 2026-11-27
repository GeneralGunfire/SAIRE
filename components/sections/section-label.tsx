export function SectionLabel({
  index,
  label,
  note,
  tone = 'light'
}: {
  index: string
  label: string
  note?: string
  tone?: 'light' | 'dark'
}) {
  const muted = tone === 'dark' ? 'text-primary-foreground/60' : 'text-muted-foreground'
  const rule = tone === 'dark' ? 'bg-primary-foreground/25' : 'bg-border'
  return (
    <div className='flex items-center gap-4 text-xs font-medium tracking-[0.18em] uppercase'>
      <span className='font-mono'>{index}</span>
      <span>{label}</span>
      <span aria-hidden='true' className={`h-px flex-1 ${rule}`} />
      {note && <span className={`${muted} max-sm:hidden`}>{note}</span>}
    </div>
  )
}
