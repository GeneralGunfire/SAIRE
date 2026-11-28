// Account types and their separate destinations. Reader and Team share one UI but never share routes.

export type AccountType = 'reader' | 'team'

type AccountConfig = {
  label: string
  title: string
  description: string
  /** Where a successful login goes. Each account type has its own area. */
  destination: string
  /** Link to the *other* login, so people who land on the wrong one can switch. */
  switchTo: { prompt: string; label: string; href: string }
  /** Only readers can register themselves. */
  createAccountHref: string | null
}

export const accounts: Record<AccountType, AccountConfig> = {
  reader: {
    label: 'Reader account',
    title: 'Welcome back',
    description: 'Enter your credentials to read our latest articles and research.',
    destination: '/reader',
    switchTo: { prompt: 'Part of the SAIRE team?', label: 'Team login', href: '/team/login' },
    createAccountHref: '/register'
  },
  team: {
    label: 'Team account',
    title: 'Team login',
    description: 'Enter your credentials to access the team workspace.',
    destination: '/team',
    switchTo: { prompt: 'Looking for the reader site?', label: 'Reader login', href: '/login' },
    createAccountHref: null
  }
}

// One of the existing project photographs, used in the right-hand strip.
export const authImage = {
  src: '/assets/saire/login-flag-building.webp',
  alt: 'Aerial view of central Johannesburg, with a building painted as the South African flag among older office blocks',
  position: '14% 50%'
}
