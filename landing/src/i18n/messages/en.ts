import type { LandingMessages } from '../types';

export const en = {
  locale: 'en',
  langSwitch: {
    label: 'ES',
    ariaLabel: 'Cambiar a español',
    targetLocale: 'es',
  },
  layout: {
    menu: 'Menu',
    skipToContent: 'Skip to content',
    navProblem: 'Problem',
    navWhat: 'What is Pacto',
    navValues: 'Values',
    navFeatures: 'Features',
    navDownload: 'Download',
    navHowItWorks: 'How it works',
    getPacto: 'Get Pacto',
    keywords:
      'Pacto, private messenger, encrypted messaging, end-to-end encryption, decentralized, privacy, secure messaging, open source, no metadata, no KYC, no ads, free messaging, wargame, governance, nostr, ethereum',
    ogImageAlt:
      'Pacto: private messaging and community governance. Your community. Your rules. Your data.',
    footerRights: '2026 Pacto. All rights reserved.',
    footerTagline: 'Your community. Your rules. Your data.',
    footerOwners: 'No owners, just us.',
    footerColPacto: 'Pacto',
    footerColElsewhere: 'Elsewhere',
    footerBlog: 'Blog',
    footerGithub: 'GitHub',
    footerYoutube: 'YouTube',
    footerFoss: 'Free and open source · desktop',
    readTheDocs: 'Read the Docs',
  },
  theme: {
    switchToDark: 'Switch to dark mode',
    switchToLight: 'Switch to light mode',
  },
  platform: {
    comingSoon: 'Coming Soon',
    getPactoFor: 'Get Pacto for {os}',
    downloadFor: 'Download for {os}',
    downloadForYourOs: 'Download for your OS',
    showAllDownloads: 'Show all Downloads',
    hideAllDownloads: 'Hide all downloads',
    platformNote: 'Available for Windows, macOS (Apple Silicon) & Linux',
    platformNoteUnavailable: 'Release data unavailable. View all releases on GitHub.',
    noDownloads: 'No downloads available',
    downloadLink: 'Download',
    yourOs: 'your OS',
    copyDesktopLink: 'Copy desktop link',
    copySuccess: 'Link copied. Paste it into a message to yourself.',
    copyFailure: 'Copy failed. The link is github.com/covenant-gov/pacto-app/releases',
  },
  home: {
    title: 'Pacto',
    description:
      'Pacto is private messaging plus real governance: encrypted chats, on-chain proposals, and shared treasury. Your community, your rules, your data.',
    heroKicker: 'Private messaging + governance',
    heroPoster: 'Ningún dueño, solo nosotros.',
    heroPosterAccent: 'solo nosotros.',
    heroTranslation: 'No owners, just us.',
    heroTitle: 'Your community. Your rules. Your data.',
    heroTitleEm: 'Your data.',
    heroSub:
      'Pacto is private messaging plus real governance: built so nobody can read your messages, freeze your funds, or shut down your group.',
    howItWorks: 'How it Works',
    problemEyebrow: 'Problem',
    problemTitle: "Don't give your data away",
    problemBody:
      "Most community tools trade convenience for control. Your chats, member lists, and group decisions live on someone else's servers — readable, sellable, and one policy change away from disappearing. That is the wrong bargain for groups that need to organize privately.",
    problemCloseLead: 'Pacto starts from a different assumption:',
    problemCloseRest: 'the group is the institution, not a tenant.',
    problemBoardYourGroup: 'Your group',
    problemBoardTheirPlatform: 'Their platform',
    problemBoardRows: [
      { left: 'Chats', right: 'Readable' },
      { left: 'Member lists', right: 'Sellable' },
      { left: 'Group decisions', right: 'Revocable' },
    ],
    problemBoardStamp: 'One policy change from gone.',
    whatEyebrow: 'What is Pacto',
    whatTitle: 'A communication tool for your community',
    whatBody:
      'Pacto is infrastructure for communities that want encrypted messaging, on-chain voting, and a shared treasury — without middlemen holding the keys. You run the group; the protocol carries the messages and records the decisions.',
    whatAnatomy: [
      {
        label: 'Chat',
        title: 'Talk without a middleman.',
        body: 'Encrypted by default. Your words stay between the people in the room.',
      },
      {
        label: 'Proposals',
        title: 'Put the question to the group.',
        body: 'No buried threads, no admin deciding for everyone.',
      },
      {
        label: 'Vote',
        title: 'Make the decision visible.',
        body: 'Every big call is recorded on chain and owned by the group.',
      },
      {
        label: 'Treasury',
        title: 'Hold the money together.',
        body: 'Collect, spend, and audit together, with the books open.',
      },
    ],
    movesTitle: "Three moves. Then you're organizing.",
    movesSub: 'Start small. Keep your own shape.',
    movesLink: 'Read How it Works →',
    movesSteps: [
      {
        title: 'Start a squad.',
        body: 'Name it, set the rules, invite the first people.',
      },
      {
        title: 'Talk and decide.',
        body: 'Chat privately, write proposals, vote when it matters.',
      },
      {
        title: 'Keep shared funds in view.',
        body: 'Every treasury move stays visible to the group.',
      },
    ],
    valuesEyebrow: 'Values',
    valuesTitle: 'This is what we stand for',
    valuesBody: 'We stand by these principles every time we build something new for Pacto.',
    valueCards: [
      {
        title: 'Private by design, not by promise.',
        body: 'End-to-end encryption and metadata-protected groups mean your conversations stay between members — not on a server that can be mined or subpoenaed.',
      },
      {
        title: 'Resistant to shutdown: no one holds the kill switch.',
        body: 'No central host can freeze your community. Relays and on-chain state keep coordination alive even when a single operator goes dark.',
      },
      {
        title: 'Governed by you: every big decision, on-chain and visible.',
        body: 'Proposals and votes settle on chain so authority is explicit, auditable, and owned by the group — not buried in an admin panel.',
      },
      {
        title: 'Made for doing things, not for speculating.',
        body: 'Pacto is infrastructure for organizing and governing together. It is not a speculative token game or engagement farm.',
      },
    ],
    featuresEyebrow: 'Features',
    featuresTitle: 'Use Pacto for what really matters to you',
    featuresVideoAria: 'Video placeholder',
    featureCards: [
      {
        title: 'End-to-end encrypted chat',
        body: 'Direct messages and group channels stay private between participants, with encryption that is the default — not an optional mode.',
      },
      {
        title: 'On-chain proposals & voting',
        body: 'Group decisions are proposed, voted, and recorded on chain so outcomes are durable and hard to rewrite after the fact.',
      },
      {
        title: 'Transparent treasury management',
        body: 'Shared funds move with visible rules and on-chain history, so the community can track what was authorized and what was spent.',
      },
      {
        title: 'Censorship resistance, baked in',
        body: 'Without a single central server holding your group hostage, shutting one operator down does not erase the community.',
      },
    ],
    downloadEyebrow: 'Download Pacto',
    downloadTitle: 'Start using Pacto today',
    downloadBody:
      'Live now on macOS (Apple Silicon), Linux, and Windows. You can also grab the source and build it yourself.',
    downloadNote: 'Desktop only for now. No mobile app yet.',
    downloadBuildFromSource: 'Build from source',
    downloadPhoneEyebrow: 'On your phone?',
    downloadPhoneTitle: 'Send the desktop link to yourself.',
    downloadMacArch: 'Apple Silicon',
    downloadWinArch: 'Desktop · x64',
    downloadLinuxArch: 'AppImage · .deb',
    resourcesTitle: 'Everything you need to get started',
    resourcesBody:
      "From setup to governance flows to managing your treasury, our docs walk you through every part of Pacto so you're never guessing.",
    readDocs: 'Read the Docs',
    wargame: 'Wargame',
    trustTitle: 'Trust is a structure, not a slogan.',
    trustSub: "You don't have to take our word for it.",
    trustCards: [
      {
        title: 'Open source',
        body: 'Read the code and the commits. See what the app actually does.',
        linkLabel: 'covenant-gov/pacto-app',
      },
      {
        title: 'Signed builds',
        body: 'Download from the official release page and check the signature before you install.',
        linkLabel: 'Verify a release',
      },
      {
        title: 'No central server to seize',
        body: "Chats ride on independent Nostr relays; rules and funds live on Ethereum. Your group doesn't depend on one server staying friendly.",
      },
    ],
    trustBlogCallout: 'Learn more at our blog',
    faqTitle: 'Questions before you move your group.',
    faqItems: [
      {
        question: 'Is Pacto free?',
        answer:
          'Yes. Pacto is FOSS: free and open-source software. Free to use, free to read, free to fork. No catch.',
      },
      {
        question: 'Where do messages live?',
        answer:
          'On Nostr, an open network of independent relays. Messages are end-to-end encrypted, so the people in the conversation hold the keys, not a company.',
      },
      {
        question: 'Do I need crypto to start?',
        answer:
          'No. Set a PIN and claim a username, and eligible actions get sponsored gas.',
        gasLink: 'How free gas works',
      },
      {
        question: 'What about mobile?',
        answer:
          'Not yet. Pacto is desktop-only for now, on macOS (Apple Silicon), Windows, and Linux.',
      },
      {
        question: 'Can my group use it in Spanish?',
        answer: 'Yes. Spanish is a first language here, not an afterthought.',
      },
      {
        question: 'Is this a token project?',
        answer:
          'No. Pacto is for private messaging, real governance, and shared funds. It is not a speculation game.',
      },
    ],
  },
  howItWorks: {
    title: 'How it Works · Pacto',
    description:
      'How Pacto links Nostr and Ethereum, how a group can replace its captain by mutiny, and how Pacto pays your gas fees.',
    heading: 'How it Works',
    heroKicker: 'Pacto',
    lede:
      "Pacto uses two networks. Your chats run on Nostr, so they stay private. Your group's rules and shared money live on Ethereum, where anyone can check them. One recovery phrase gives you a key for each network, and the two keys vouch for each other. If your group outgrows its first leader, the crew can vote that leader out. After you claim a username, Pacto pays your transaction fees, so you don't need to buy crypto to start.",
    tocLabel: 'On this page',
    toc: ['Nostr and Ethereum', 'Changing leaders', 'Free gas'],
    bindingEyebrow: 'One identity on two networks',
    bindingHeading: 'How Pacto links Nostr and Ethereum',
    twoNetworksTitle: 'Two networks, two jobs',
    nostrP1:
      '<strong>Nostr</strong> is an open network for sending messages. Independent servers called relays pass messages along, and no single company runs them. Pacto uses Nostr for chats and groups. They are hard to censor and hard to read in secret.',
    ethP1:
      '<strong>Ethereum</strong> is a public blockchain. Think of it as a shared record that anyone can read and nobody can quietly edit. It can keep track of votes, permissions, and balances. Pacto uses Ethereum for three things: <strong>governance</strong> (how the group makes decisions), <strong>access control</strong> (who is allowed to do what), and <strong>finance</strong> (the group\'s shared money). Anyone can check those rules and balances.',
    governTitle: 'What can a group govern?',
    governP1:
      'In most DAO tools, whoever holds the most tokens wins the vote, and the only thing being voted on is the treasury. (A DAO is an online group that makes decisions by on-chain vote.) That\'s useful, but it\'s a narrow idea of governance. Pacto also lets you govern who\'s in the group, what roles they hold, and what they can do in the app.',
    governIntro: 'A Pacto group can govern three things:',
    governPeople:
      '<strong>People.</strong> Who belongs to the group, who holds which role, and how those roles change.',
    governApp:
      '<strong>The app.</strong> What each member can do in the app comes from access rules on Ethereum. If the group changes the rules, the app changes with them.',
    governAssets:
      "<strong>Assets.</strong> The group's treasury and other shared resources follow the same rules as the people who use them.",
    governP2:
      'Most online groups meet on servers that a company owns, and the company sets the rules. In Pacto, the group sets the rules for the app it uses to organize.',
    twoKeysTitle: 'Two keys, one person',
    twoKeysP1:
      'On Nostr, you act with a <strong>Nostr key</strong>. On Ethereum, you act with an <strong>Ethereum key</strong>. A key is a secret that lets you sign actions as yourself. The Pacto app creates both keys from one <strong>recovery phrase</strong>, the list of words that backs up your account. You only have one thing to back up.',
    twoKeysP2:
      "The two networks don't know about each other, though. On their own, nobody can tell that a chat identity and an Ethereum account belong to the same person. Pacto solves this by binding the two keys together.",
    signTitle: 'Each key signs the other',
    signP1:
      '<strong>Signing</strong> means using a private key to create a proof that you control it. The proof doesn\'t reveal the key.',
    signP2:
      'In the app, your Nostr key signs a message that says you own a specific Ethereum key. Your Ethereum key signs a message that says you own that Nostr key. Once each key has vouched for the other, anyone can check that the chat identity and the Ethereum account belong to the same person. We call this a <strong>cross-network identity</strong>. You chat privately on Nostr, and you take part in governance on Ethereum, as one person.',
    govEyebrow: 'Built on Hats Protocol',
    govHeading: 'Leadership that can change',
    govP1:
      '<strong>Pacto Gov</strong> is Pacto\'s governance system. It works like a pirate ship, with a <strong>Captain</strong> and a <strong>Crew</strong>. You can also read it as a startup, with a founder and contributors. A clear leader helps a new group move fast, so Pacto starts that way on purpose.',
    govP2:
      'Groups change as they grow. What works for five people often stops working at fifty. Most organizations have no on-chain way to change who is in charge.',
    govP3:
      "Pacto has <strong>mutiny</strong>. A mutiny passes when yeas reach 51% of the snapshot. Whoever leads can be replaced.",
    twoPartyTitle: 'The two-party system',
    twoPartyIntro: 'The captain and the crew each have powers over the other:',
    twoPartyList: [
      'The captain picks the crew.',
      'The captain and the crew can both make proposals.',
      'The crew votes on proposals and on spending from the treasury. A vote needs a <strong>quorum</strong> to count, which is the minimum share of the crew that has to take part.',
      'The captain can approve or veto what the crew passes.',
      'The crew can mutiny against the captain.',
    ],
    twoPartyClose: 'All of this runs inside one Hats tree.',
    treeTitle: 'One tree for people and contracts',
    treeP1:
      'Hats Protocol organizes roles in a tree. In Pacto, you can see the whole governance setup and the people in it on one screen. The tree shows the top hat, the treasury, the quartermaster (which manages the crew list), mutiny, the captain, and the crew.',
    treeP2:
      'A role in Hats is called a hat, and whoever holds it is the wearer. A wearer can be a person, using their linked Ethereum identity. A wearer can also be a smart contract, such as the Treasury Safe, the Mutiny module, or the Quartermaster. People and contracts use the same tree and the same rules.',
    hatsAlt:
      'Hats tree explorer showing Top hat with Treasury Safe, Treasury Authority, Quartermaster with Crew wearers, and Mutiny module above Captain and Squad Admin',
    hatsCaption:
      'The Hats tree lists every role, who wears it, and which contracts are involved. People and smart contracts appear in the same org chart, on Ethereum.',
    treeClose:
      "The captain hat doesn't have to stay with one person. When the captain is a person, the hat sits on an <strong>EOA</strong> (externally owned account, which is a regular wallet controlled by one person). The crew can replace that account with another person, with a <strong>multisig</strong> (a wallet that needs several people to approve each action), or with any other smart contract. The captain hat can go to whichever on-chain account the crew picks next.",
    gasEyebrow: 'EIP-7702 · built-in wallet',
    gasHeading: 'Free gas for members',
    gasP1:
      "<strong>Gas</strong> is the fee Ethereum charges to process a transaction. It's paid in ETH. In Pacto, you don't pay it after you claim a username.",
    gasPin:
      "Open Pacto, set a <strong>PIN</strong>, and you're in. The app creates your <strong>Nostr</strong> key and your <strong>Ethereum</strong> key on your device and encrypts them there. This built-in wallet works on both networks. You don't need a browser extension or any ETH to begin.",
    gasUsername:
      'Next, you claim a unique <strong>username</strong>. Claiming it mints an NFT (a unique token) to your account. That NFT is your <strong>gas pass</strong>: holding it makes you eligible for <strong>gas sponsorship</strong>. With it, many Pacto actions run without you holding any ETH, including actions on the contracts in your group\'s Hats tree.',
    gasPoolsIntro: 'Two pools pay for sponsored actions:',
    gasPoolApp: 'The <strong>app-wide pool</strong> covers onboarding and protocol actions.',
    gasPoolSquad:
      'Each squad (a Pacto group) can set up its own <strong>squad sponsor</strong>, so the group pays gas for its members.',
    gasEip:
      "Both pools use Pacto's custom <strong>EIP-7702</strong> account. EIP-7702 is an Ethereum feature that lets a regular account run smart-contract code. Because of it, the same key you already have can send sponsored <strong>UserOps</strong>, which are transaction requests that a sponsor pays for.",
    gasNostr:
      "Pacto can afford a gas pool because chats run on <strong>Nostr</strong>, a network of independent relays, and not on a company's cloud. Pacto doesn't pay for a Discord- or Slack-sized server fleet to keep your chats alive. That leaves room in the budget to pay on-chain gas, so organizers can start governing right away.",
    gasSponsor:
      'If the core team ever stops topping up the app-wide pool, squads can still set up their own sponsor from the app and keep their members active. Sponsorship is a normal feature of the app, and any squad can run it.',
    gasClose:
      "A governable app can still be easy to use if you've never touched crypto. You set a PIN, your keys stay on your device, you pick a username, and Pacto pays the gas.",
    closingTitle: 'Next steps',
    closingBody:
      'That covers the main ideas. For setup and developer details, see the GitHub docs. To try the app, download Pacto.',
    readBlog: 'Read Blog',
    backHome: '← Back to Pacto',
    diagrams: {
      twoNetworks: {
        ariaLabel:
          'Nostr handles private chat. Ethereum handles governance, access control, and finance.',
        nostrLabel: 'Nostr',
        nostrRole: 'Open messaging network',
        nostrOutcome: 'Private chat',
        ethLabel: 'Ethereum',
        ethRole: "Public ledger that can't be edited",
        stack: ['Governance', 'Access control', 'Finance'],
        caption:
          'Nostr carries your chats. Ethereum records how the group decides, who can do what, and who owns the shared funds.',
      },
      mutualBind: {
        ariaLabel:
          'Your Nostr key and your Ethereum key each sign a message saying you own the other. Together they form one cross-network identity.',
        nostrKey: 'Nostr key',
        nostrHint: 'Your chat identity',
        ethKey: 'Ethereum key',
        ethHint: 'Your governance identity',
        arrowTop: 'signs: I own this Ethereum key',
        arrowBottom: 'signs: I own this Nostr key',
        stepNostr: 'Nostr key signs: “I own this Ethereum key”',
        stepEth: 'Ethereum key signs: “I own this Nostr key”',
        resultLabel: 'Cross-network identity',
        resultBody: 'Private chat on Nostr · governance on Ethereum',
        caption:
          'Signing proves you control a key without revealing it. When each key vouches for the other, both networks point to the same person.',
      },
      twoParty: {
        ariaLabel:
          'The captain picks the crew. The captain and the crew can both make proposals. The crew votes, and a quorum is required. The captain can approve or veto. The crew can mutiny against the captain.',
        captainName: 'Captain',
        captainHint: 'Founder or leader',
        crewName: 'Crew',
        crewHint: 'Contributors',
        edges: [
          'The <span class="edge-from">captain</span> picks the <span class="edge-to">crew</span>',
          'The <span class="edge-from">captain</span> and the <span class="edge-from">crew</span> can both make <span class="edge-to">proposals</span>',
          'The <span class="edge-from">crew</span> votes on <span class="edge-to">proposals and the treasury</span> (needs a quorum)',
          'The <span class="edge-from">captain</span> can <span class="edge-to">approve or veto</span>',
        ],
        mutinyLineHtml:
          'The <span class="edge-from">crew</span> can <strong class="edge-mutiny">mutiny</strong> against the <span class="edge-to">captain</span>',
        resultLabel: 'The captain can always be replaced',
        resultBody:
          'A new group needs a captain at first. When the community outgrows that setup, the crew can use mutiny to choose a new one.',
        caption:
          'Inside one Hats tree, the captain and the crew keep each other in check. If the leadership stops working for the group, the crew can use mutiny to replace it.',
      },
      gas: {
        ariaLabel:
          'Setting a PIN creates your keys on your device. Claiming a username mints an NFT, your gas pass, that makes you eligible for gas sponsorship. Sponsored actions are paid from the app-wide pool or a squad pool, using EIP-7702.',
        step1Title: 'Set a PIN',
        step1Body: 'Your Nostr and Ethereum keys are created on your device and encrypted',
        step2Title: 'Claim a username',
        step2Body: 'This mints an NFT, your gas pass, that makes you eligible for free gas',
        step3Title: 'Take action',
        step3Body: 'EIP-7702 sponsors the gas for eligible Pacto actions',
        tierGlobalLabel: 'App-wide pool',
        tierGlobalBody: 'Pays for eligible members and protocol actions',
        tierSquadLabel: 'Squad pool',
        tierSquadBody: 'Each squad can set up its own sponsor in the app',
        caption:
          'You get a wallet that works on both networks, and sponsored actions are paid from the app-wide pool or a squad pool. You never have to buy ETH to get started.',
      },
    },
  },
  wargame: {
    title: 'Wargame · Pacto',
    description:
      'Rules for Pacto war-game mode: same governance protocol, accelerated timings, Sepolia only.',
    heading: 'Wargame',
    lede:
      'Practice Pacto Gov on the Sepolia test network. It uses the same rules as real governance, but timers are shorter and nothing you do here affects a real group.',
    sections: [
      {
        heading: 'Same protocol, not the live stack',
        paragraphs: [
          'War-game mode runs the same on-chain governance as production. It does <strong>not</strong> replace real gov. Practice lives on <strong>WarGameRegistry</strong>. Production stays on <strong>NavePirataRegistry</strong>, the Launchpad “Deployed” slot, and the <code>pacto_gov</code> singleton.',
          'If you start a new practice game, the old one ends. Your real treasury and captain stay as they are.',
        ],
      },
      {
        heading: 'Two channels',
        items: [
          '<code>squad-dashboard</code>: real governance and treasury.',
          '<code>squad-wargame</code>: play hub. It appears after the first war-game deploy and stays as a virtual row (not a separate chat group).',
        ],
      },
      {
        heading: 'Timings',
        items: [
          '<strong>War-game default:</strong> 5 minutes for crew-change delay and proposal expiry. Customizable down to 1 minute.',
          '<strong>Production default:</strong> 7 days for both.',
          'Those two knobs also seed mutiny expiry and crew-offboard expiry at deploy.',
        ],
      },
      {
        heading: 'Crew votes (Treasury Authority)',
        paragraphs: [
          'Treasury proposals use one of two crew-vote modes. You can switch them in the app; flipping mode is itself a two-body proposal.',
        ],
        items: [
          '<strong>Majority (51%):</strong> passes when 2 × yeas &gt; snapshot. Abstain counts against.',
          '<strong>Quorum (30% default):</strong> passes when at least that share of the snapshot votes <em>and</em> yeas exceed nays.',
        ],
      },
      {
        heading: 'What the switch does not change',
        items: [
          "<strong>Mutiny</strong> is always 51% of the snapshot, independent of the Treasury Authority vote-mode switch. There is no extra vote delay, so it executes as soon as yeas hit 51%. It <strong>does expire</strong> after the proposal-expiry window (5 minutes in war-game, 7 days in production). After the deadline, anyone can expire a stuck mutiny so a failed round does not pin the squad.",
          '<strong>Crew-led offboard</strong> is always quorum-of-cast on Quartermaster, independent of the Treasury Authority switch.',
        ],
      },
      {
        heading: 'How a round works',
        items: [
          'Sepolia only. Real gov can use any configured network.',
          'One Active war-game stack at a time.',
          'Retire and redeploy as often as you like.',
          'Any member can start. The starter is captain for the round.',
          'After deploy, the captain may randomize from Mutiny (Governance → Captain).',
          'Typical loop: start, propose, vote, mutiny if you need a new captain. Video, if you use it, stays out of band.',
        ],
      },
    ],
    closingTitle: 'Next steps',
    closingBody:
      'Those are the core ideas. For setup and developer detail, use the GitHub docs. To try the app, download Pacto.',
    readBlog: 'Read Blog',
    backHome: '← Back to Pacto',
    getPacto: 'Get Pacto',
    readDocs: 'Read the Docs',
  },
  blog: {
    title: 'Blog · Pacto',
    description:
      'News and ideas from Pacto: private communication, community governance and the people shaping the project.',
    heading: 'The Pacto blog',
    introduction: 'Updates, ideas and invitations to help shape Pacto.',
    elsewhereHeading: 'More from Pacto',
    externalTitle: 'Building the Network-State Substrate',
    externalDescription:
      'The ideas behind Pacto: connecting private communication with community governance.',
    externalAction: 'Read on Substack',
  },
  mocks: {
    shared: {
      live: 'Live',
      wargame: 'Wargame',
      tabStatus: 'Status',
      tabGovernance: 'Governance',
      tabTreasury: 'Treasury',
      tabCrew: 'Crew',
      e2e: 'End-to-end encrypted',
      captionNightWatch: 'Illustrative mock · Night Watch theme',
    },
    hero: {
      aria:
        "Illustrative mock of the Pacto desktop app in the Slate theme: the Huerta Común squad's governance channel in Wargame mode, with an open proposal to hold the neighborhood assembly every first Thursday and members discussing it.",
      crumbSquad: 'Huerta Común',
      crumbChannel: 'Governance',
      searchHint: 'Ctrl+K',
      bellCount: '3',
      railLabel: 'Pacto',
      squadName: 'Huerta Común',
      chanAnnouncements: '# announcements',
      chanAnnouncementsBadge: '2',
      chanGovernance: '# governance',
      chanGeneral: '# general',
      chanSeeds: '# seeds',
      createChannel: '+ Create channel',
      partnerSquads: 'Partner squads',
      pairWithSquad: '+ Pair with squad…',
      title: '# governance',
      meta1: 'Active · Sepolia · Round 3',
      meta2: 'Delay: 5 minutes · Mode: Wargame',
      proposalTag: 'Proposal #14 · open',
      proposalTitle: 'Hold the neighborhood assembly every first Thursday',
      votesFor: 'for',
      votesAgainst: 'against',
      timeLeft: '4m left',
      voteAgainst: 'Vote against',
      voteFor: 'Vote for',
      msg1Name: 'Lucía',
      msg1Time: '09:12',
      msg1Body: 'Thursdays work better for the night shift crew.',
      msg2Name: 'Mateo',
      msg2Time: '09:15',
      msg2Body: "Voted for. I'll bring the sign-up sheet ✍️",
      composer: 'Message #governance',
      enterToSend: 'Enter to send',
      caption1: 'Illustrative mock · Slate theme',
      caption2: 'Modeled on the rebranded app (dev build)',
    },
    governance: {
      aria:
        'Illustrative Night Watch mock of the Governance tab in Pacto: a Hats tree with the Top hat worn by the Treasury Safe, and Treasury Authority, Quartermaster and Mutiny roles above the Crew and the Captain.',
      title: '# squad-wargame',
      meta: 'Active · Sepolia · Round 3 · Delay: 5 minutes',
      topHatName: 'Top hat',
      topHatWearer: 'Treasury Safe',
      of1: '1 of 1',
      taName: 'Treasury Authority',
      taWearer: 'Treasury Authority',
      submitProposal: 'Submit proposal',
      voteMode: 'Vote mode',
      qmName: 'Quartermaster',
      qmWearer: 'Quartermaster',
      proposeOffboard: 'Propose offboard',
      mutinyName: 'Mutiny',
      mutinyWearer: 'Mutiny module',
      startMutiny: 'Start mutiny',
      crewName: 'Crew',
      crewWearer: 'Crew',
      crewCount: '24',
      captainName: 'Captain',
      captainWearer: 'Lucía',
      caption2: 'Governance tab, Hats tree',
    },
    dm: {
      aria:
        "Illustrative Night Watch mock of the Pacto desktop app's direct messages: a Friends list and an encrypted conversation with Ana about Saturday's shift.",
      crumbSection: 'DMs',
      crumbName: 'Ana',
      bellCount: '1',
      friends: 'Friends',
      friendAna: 'Ana',
      friendMateo: 'Mateo',
      friendSofia: 'Sofía',
      threadTitle: 'Ana',
      msg1Name: 'Ana',
      msg1Time: '18:02',
      msg1Body: "Can you swap Saturday's pantry shift?",
      msg2Name: 'You',
      msg2Time: '18:05',
      msg2Body: "Yes, I'll take it. See you at 9.",
      composer: 'Message Ana',
    },
  },
} satisfies LandingMessages;