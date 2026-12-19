/**
 * Scripted model output for trying the board without speech: an intake round, then some ticks.
 * Invented examples, no real people.
 */
export const DEMO_LINES = [
  'title "What we\'re dealing with"',
  'add #new1 "Too many newsletters in my inbox" in "Email"',
  'add #new2 "Instagram takes two hours a day" in "Social media"',
  'add #new3 "Chasing unpaid invoices" in "Money"',
  'add #new4 "Answering the same questions again and again" in "Email"',
  'add #new5 "No idea what to post this week" in "Social media"',
  'add #new6 "Scared of breaking the website" in "Tech"',
  'add #new7 "Month-end bookkeeping" in "Money"',
  'add #new8 "Booking calls back and forth" in "Admin"',
  'add #new9 "The newsletter takes a whole day" in "Email"',
  'add #new10 "Keeping the course page up to date" in "Tech"',
  'merge #new9 into #new1',
  'tick #new8',
]

const CATS = ['Email', 'Social media', 'Money', 'Tech', 'Admin', 'Clients']
const THINGS = [
  'Replying to enquiries', 'Writing captions', 'Sending quotes', 'Updating prices', 'Planning next month',
  'Finding old files', 'Chasing reviews', 'Filing receipts', 'Scheduling posts', 'Onboarding new clients',
  'Fixing broken links', 'Answering DMs', 'Tracking expenses', 'Sorting photos', 'Writing blog posts',
  'Following up leads', 'Renewing domains', 'Booking suppliers', 'Updating the CRM', 'Making invoices',
  'Checking analytics', 'Resizing images', 'Drafting proposals', 'Managing passwords', 'Recording videos',
]

/** 50 distinct items across six categories, for the frame-rate test. */
export function stressLines(n = 50): string[] {
  const out: string[] = []
  for (let i = 0; i < n; i++) {
    const thing = THINGS[i % THINGS.length]
    const round = Math.floor(i / THINGS.length)
    out.push(`add "${thing}${round ? ` (${round + 1})` : ''}" in "${CATS[i % CATS.length]}"`)
  }
  return out
}
