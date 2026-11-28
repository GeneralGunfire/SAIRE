// Copy and structure for the public landing page.
// Everything marked `placeholder` is illustrative demo content: SAIRE has not yet published any research.

const A = '/assets/saire'

export const images = {
  city: `${A}/investigation-city.webp`,
  society: `${A}/society-transport.webp`,
  energy: `${A}/infrastructure-energy.webp`,
  water: `${A}/public-services-water.webp`,
  economy: `${A}/economy-small-business.webp`,
  civic: `${A}/institutions-civic.webp`,
  street: `${A}/systems-street.webp`,
  geography: `${A}/geography-context.webp`,
  desk: `${A}/evidence-desk.webp`,
  roads: `${A}/research-roads.webp`,
  grid: `${A}/process-grid.webp`,
  about: `${A}/about-city.webp`,
  court: `${A}/standards-court.webp`,
  closing: `${A}/closing-landscape.webp`
}

export type Area = {
  n: string
  title: string
  summary: string
  asks: string
  image: string
  alt: string
  position: string
}

export const areas: Area[] = [
  {
    n: '01',
    title: 'Governance & Institutions',
    summary: 'How public bodies are structured, resourced and held to account.',
    asks: 'Who decides, who is responsible, and who checks?',
    image: images.civic,
    alt: 'A modern magistrate’s court building at dusk',
    position: '40% 50%'
  },
  {
    n: '02',
    title: 'Society & Communities',
    summary: 'The conditions of everyday life: how people move, work, live and are served.',
    asks: 'What does daily life actually depend on?',
    image: images.society,
    alt: 'Commuters seated inside a minibus taxi',
    position: '50% 45%'
  },
  {
    n: '03',
    title: 'Economy & Development',
    summary: 'Small business, informal trade, local economies and the policies that shape them.',
    asks: 'Where does economic activity happen, and what supports it?',
    image: images.economy,
    alt: 'Two shopkeepers seated outside a neighbourhood shop',
    position: '55% 50%'
  },
  {
    n: '04',
    title: 'Infrastructure & Public Services',
    summary: 'Energy, water, transport and the networks that quietly hold everything else up.',
    asks: 'What is built, who maintains it, and what happens when it fails?',
    image: images.energy,
    alt: 'High-voltage pylons crossing open veld under a deep blue sky',
    position: '50% 40%'
  },
  {
    n: '05',
    title: 'Policy & Regulation',
    summary: 'The rules, mandates and oversight that govern how services are planned and delivered.',
    asks: 'What does the rule say, and what happens in practice?',
    image: images.water,
    alt: 'Aerial view of a wastewater treatment works',
    position: '50% 55%'
  },
  {
    n: '06',
    title: 'Systems & Structural Issues',
    summary: 'The underlying causes that connect problems which look separate on the surface.',
    asks: 'What is the pattern beneath the individual story?',
    image: images.street,
    alt: 'A busy inner-city street lined with informal traders',
    position: '40% 50%'
  }
]

export type Publication = {
  type: string
  title: string
  description: string
  date: string
  reading: string
}

export const featuredPublication: Publication = {
  type: 'Research report',
  title: 'The road network is not the whole picture: a framework for examining access',
  description:
    'A sample layout entry showing how a long-form research report would be presented, with its summary, type and reading time.',
  date: 'Placeholder date',
  reading: '18 min read'
}

export const publications: Publication[] = [
  {
    type: 'Investigation',
    title: 'Tracing responsibility across three spheres of government',
    description: 'Illustrative entry: how an investigation into shared responsibility would be listed.',
    date: 'Placeholder date',
    reading: '14 min read'
  },
  {
    type: 'Analysis',
    title: 'Reading a municipal budget: where to look first',
    description: 'Illustrative entry: an analytical piece explaining a public document.',
    date: 'Placeholder date',
    reading: '9 min read'
  },
  {
    type: 'Examination',
    title: 'Where the power lines pass: infrastructure beside informal settlement',
    description: 'Illustrative entry: an examination of how infrastructure and communities share space.',
    date: 'Placeholder date',
    reading: '12 min read'
  },
  {
    type: 'Method note',
    title: 'How we weigh a source',
    description: 'Illustrative entry: a short note on source evaluation.',
    date: 'Placeholder date',
    reading: '5 min read'
  }
]

export const stages = [
  {
    n: '01',
    title: 'Identify',
    body: 'We start with an issue, question, problem or trend that deserves a closer look, and define what we are actually trying to understand.'
  },
  {
    n: '02',
    title: 'Investigate',
    body: 'We gather the relevant information: sources, records, data and context, noting where each piece came from.'
  },
  {
    n: '03',
    title: 'Examine',
    body: 'We assess the evidence, test claims, trace relationships and look at the systems underneath the surface.'
  },
  {
    n: '04',
    title: 'Contextualise',
    body: 'We place findings in their wider setting: causes, consequences and the structures that connect them.'
  },
  {
    n: '05',
    title: 'Publish',
    body: 'We present findings, analysis and conclusions in a clear, accessible and transparent form, with the reasoning shown.'
  }
]

export const principles = [
  { title: 'Evidence first', body: 'Claims follow from what the evidence supports, not the reverse.' },
  { title: 'Source evaluation', body: 'Every source is weighed for reliability, proximity and possible bias.' },
  { title: 'Accuracy', body: 'Details are checked before they are published.' },
  { title: 'Context', body: 'Findings are placed in their wider setting so they are not misread.' },
  { title: 'Transparency', body: 'We aim to show our sources and reasoning, and to be open about limits.' },
  {
    title: 'Fact, analysis, interpretation',
    body: 'Established facts, analysis, interpretation and uncertainty are kept distinct.'
  },
  { title: 'Responsible use of information', body: 'Information is handled with care for the people it concerns.' },
  { title: 'Corrections', body: 'When errors are identified, they are corrected openly.' }
]
