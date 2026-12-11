export const blogContent = {
  locale: 'en',
  navLabel: 'Blog',
  title: 'Blog · Pacto',
  description: 'News and ideas from Pacto: private communication, community governance and the people shaping the project.',
  heading: 'The Pacto blog',
  introduction: 'Updates, ideas and invitations to help shape Pacto.',
  readArticle: 'Read the announcement',
  backToBlog: 'All posts',
  featuredLabel: 'Featured article',
  bannerLead: 'New on the blog:',
  bannerAction: 'Read Blog',
  elsewhereHeading: 'More from Pacto',
  externalArticle: {
    title: 'Building the Network-State Substrate',
    href: 'https://dpunk1.substack.com/p/building-the-network-state-substrate',
    description: 'The ideas behind Pacto: connecting private communication with community governance.',
    action: 'Read on Substack',
  },
} as const;

export const logoContestPost = {
  path: 'blog/introducing-the-logo-contest/',
  title: 'Help shape Pacto’s next identity: introducing the logo contest',
  description:
    'Announcing a volunteer community logo contest to explore design directions for Pacto’s next identity. The contest has ended; this post is kept as context for what we asked of entrants.',
  category: 'Community · Design',
  status: 'Contest ended',
  endedNotice:
    'The logo contest is over. Pacto’s current website and app logo are unchanged until a final selection, rights agreement, and shipped assets are complete.',
  ogImageAlt: 'Pacto logo contest announcement. Design Pacto’s next identity.',
  introduction:
    'A community should have a symbol it can make its own. We ran a volunteer logo contest to explore directions for Pacto’s next identity and published this announcement when we were preparing the brief and rules.',
  sections: [
    {
      heading: 'A mark for private collective action',
      paragraphs: [
        'Pacto brings private conversations, community governance and shared resources together. It is built for people who want to organize without handing their personal data to a centralized platform or passing KYC.',
        'We asked for a simple, distinctive symbol—not a miniature diagram of the technology underneath. The logo in use at the time was context, not a template to copy; a handshake was not required.',
      ],
    },
    {
      heading: 'One symbol, from favicon to desktop',
      paragraphs: [
        'The intended winning design would become Pacto’s website logo, desktop app icon and in-app identity. It needed to stay recognizable at 16px and 32px, work in monochrome, and hold up on both light and dark backgrounds.',
        'The brief called for original, entrant-created artwork: editable SVGs in color and one-color versions, a 1024×1024 PNG preview, and a short explanation of the idea. Up to three concepts per entrant were allowed. We also restricted AI-generated final logo artwork.',
      ],
    },
    {
      heading: 'Volunteer participation, with clear expectations',
      paragraphs: [
        'This was not a paid commission. Participation was voluntary and free, with no cash prize. The intended reward was adoption of the selected design and public creator credit, subject to completing the disclosed rights agreement and final assets.',
        'Entrants kept their copyrights. Submission permission covered evaluation and limited public display of previews with chosen credit; it did not let Pacto adopt non-winning artwork as its brand. Only a selected logo would require a separate written rights agreement before adoption.',
      ],
    },
    {
      heading: 'A contest inside the community',
      paragraphs: [
        'Submissions were planned for the Pacto Design Squad’s #logo-contest channel. Participants would need a Pacto account and approved Squad membership. Pseudonyms were welcome, and nobody should share a recovery phrase or private key to take part.',
        'The planned timeline gave entrants 30 days after opening, followed by screening and a shortlist, seven days of advisory community feedback, and a final ranked selection by maintainers within the next seven days. That window has now closed.',
      ],
    },
  ],
  closingHeading: 'What’s next',
  closing:
    'This announcement remains on the blog as context for the design direction we shared with the community. Pacto’s public logo in the app and on the website stays the same until maintainers complete selection, legal clearance, and asset delivery.',
} as const;