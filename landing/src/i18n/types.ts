export type Locale = 'en' | 'es';

export type LandingPageId = 'home' | 'wargame' | 'how-it-works' | 'blog';

export interface DiagramTwoNetworks {
  ariaLabel: string;
  nostrLabel: string;
  nostrRole: string;
  nostrOutcome: string;
  ethLabel: string;
  ethRole: string;
  stack: [string, string, string];
  caption: string;
}

export interface DiagramMutualBind {
  ariaLabel: string;
  nostrKey: string;
  nostrHint: string;
  ethKey: string;
  ethHint: string;
  arrowTop: string;
  arrowBottom: string;
  stepNostr: string;
  stepEth: string;
  resultLabel: string;
  resultBody: string;
  caption: string;
}

export interface DiagramTwoParty {
  ariaLabel: string;
  captainName: string;
  captainHint: string;
  crewName: string;
  crewHint: string;
  edges: [string, string, string, string];
  mutinyLineHtml: string;
  resultLabel: string;
  resultBody: string;
  caption: string;
}

export interface DiagramGas {
  ariaLabel: string;
  step1Title: string;
  step1Body: string;
  step2Title: string;
  step2Body: string;
  step3Title: string;
  step3Body: string;
  tierGlobalLabel: string;
  tierGlobalBody: string;
  tierSquadLabel: string;
  tierSquadBody: string;
  caption: string;
}

export interface MockShared {
  live: string;
  wargame: string;
  tabStatus: string;
  tabGovernance: string;
  tabTreasury: string;
  tabCrew: string;
  e2e: string;
  captionNightWatch: string;
}

export interface MockHero {
  aria: string;
  crumbSquad: string;
  crumbChannel: string;
  searchHint: string;
  bellCount: string;
  railLabel: string;
  squadName: string;
  chanAnnouncements: string;
  chanAnnouncementsBadge: string;
  chanGovernance: string;
  chanGeneral: string;
  chanSeeds: string;
  createChannel: string;
  partnerSquads: string;
  pairWithSquad: string;
  title: string;
  meta1: string;
  meta2: string;
  proposalTag: string;
  proposalTitle: string;
  votesFor: string;
  votesAgainst: string;
  timeLeft: string;
  voteAgainst: string;
  voteFor: string;
  msg1Name: string;
  msg1Time: string;
  msg1Body: string;
  msg2Name: string;
  msg2Time: string;
  msg2Body: string;
  composer: string;
  enterToSend: string;
  caption1: string;
  caption2: string;
}

export interface MockGovernance {
  aria: string;
  title: string;
  meta: string;
  topHatName: string;
  topHatWearer: string;
  of1: string;
  taName: string;
  taWearer: string;
  submitProposal: string;
  voteMode: string;
  qmName: string;
  qmWearer: string;
  proposeOffboard: string;
  mutinyName: string;
  mutinyWearer: string;
  startMutiny: string;
  crewName: string;
  crewWearer: string;
  crewCount: string;
  captainName: string;
  captainWearer: string;
  caption2: string;
}

export interface MockDm {
  aria: string;
  crumbSection: string;
  crumbName: string;
  bellCount: string;
  friends: string;
  friendAna: string;
  friendMateo: string;
  friendSofia: string;
  threadTitle: string;
  msg1Name: string;
  msg1Time: string;
  msg1Body: string;
  msg2Name: string;
  msg2Time: string;
  msg2Body: string;
  composer: string;
}

export interface LandingMessages {
  locale: Locale;
  langSwitch: {
    label: string;
    ariaLabel: string;
    targetLocale: Locale;
  };
  layout: {
    menu: string;
    skipToContent: string;
    navProblem: string;
    navWhat: string;
    navValues: string;
    navFeatures: string;
    navDownload: string;
    navHowItWorks: string;
    getPacto: string;
    keywords: string;
    ogImageAlt: string;
    footerRights: string;
    footerTerms: string;
    footerTagline: string;
    footerOwners: string;
    footerColPacto: string;
    footerColElsewhere: string;
    footerBlog: string;
    footerGithub: string;
    footerYoutube: string;
    footerFoss: string;
    readTheDocs: string;
  };
  theme: {
    switchToDark: string;
    switchToLight: string;
  };
  platform: {
    comingSoon: string;
    getPactoFor: string;
    downloadFor: string;
    downloadForYourOs: string;
    showAllDownloads: string;
    hideAllDownloads: string;
    platformNote: string;
    platformNoteUnavailable: string;
    noDownloads: string;
    downloadLink: string;
    yourOs: string;
    copyDesktopLink: string;
    copySuccess: string;
    copyFailure: string;
  };
  home: {
    title: string;
    description: string;
    heroKicker: string;
    heroPoster: string;
    heroPosterAccent: string;
    heroTranslation: string;
    heroTitle: string;
    heroTitleEm: string;
    heroSub: string;
    howItWorks: string;
    problemEyebrow: string;
    problemTitle: string;
    problemBody: string;
    problemCloseLead: string;
    problemCloseRest: string;
    problemBoardYourGroup: string;
    problemBoardTheirPlatform: string;
    problemBoardRows: Array<{ left: string; right: string }>;
    problemBoardStamp: string;
    whatEyebrow: string;
    whatTitle: string;
    whatBody: string;
    whatAnatomy: Array<{ label: string; title: string; body: string }>;
    movesTitle: string;
    movesSub: string;
    movesLink: string;
    movesSteps: Array<{ title: string; body: string }>;
    valuesEyebrow: string;
    valuesTitle: string;
    valuesBody: string;
    valueCards: Array<{ title: string; body: string }>;
    featuresEyebrow: string;
    featuresTitle: string;
    featuresVideoAria: string;
    featureCards: Array<{ title: string; body: string }>;
    downloadEyebrow: string;
    downloadTitle: string;
    downloadBody: string;
    downloadNote: string;
    downloadBuildFromSource: string;
    downloadPhoneEyebrow: string;
    downloadPhoneTitle: string;
    downloadMacArch: string;
    downloadWinArch: string;
    downloadLinuxArch: string;
    resourcesTitle: string;
    resourcesBody: string;
    readDocs: string;
    wargame: string;
    trustTitle: string;
    trustSub: string;
    trustCards: Array<{ title: string; body: string; linkLabel?: string }>;
    trustBlogCallout: string;
    faqTitle: string;
    faqItems: Array<{ question: string; answer: string; gasLink?: string }>;
  };
  howItWorks: {
    title: string;
    description: string;
    heading: string;
    lede: string;
    heroKicker: string;
    tocLabel: string;
    toc: [string, string, string];
    bindingEyebrow: string;
    bindingHeading: string;
    twoNetworksTitle: string;
    nostrP1: string;
    ethP1: string;
    governTitle: string;
    governP1: string;
    governIntro: string;
    governPeople: string;
    governApp: string;
    governAssets: string;
    governP2: string;
    twoKeysTitle: string;
    twoKeysP1: string;
    twoKeysP2: string;
    signTitle: string;
    signP1: string;
    signP2: string;
    govEyebrow: string;
    govHeading: string;
    govP1: string;
    govP2: string;
    govP3: string;
    twoPartyTitle: string;
    twoPartyIntro: string;
    twoPartyList: [string, string, string, string, string];
    twoPartyClose: string;
    treeTitle: string;
    treeP1: string;
    treeP2: string;
    hatsAlt: string;
    hatsCaption: string;
    treeClose: string;
    gasEyebrow: string;
    gasHeading: string;
    gasP1: string;
    gasPin: string;
    gasUsername: string;
    gasPoolsIntro: string;
    gasPoolApp: string;
    gasPoolSquad: string;
    gasEip: string;
    gasNostr: string;
    gasSponsor: string;
    gasClose: string;
    closingTitle: string;
    closingBody: string;
    readBlog: string;
    backHome: string;
    diagrams: {
      twoNetworks: DiagramTwoNetworks;
      mutualBind: DiagramMutualBind;
      twoParty: DiagramTwoParty;
      gas: DiagramGas;
    };
  };
  wargame: {
    title: string;
    description: string;
    heading: string;
    lede: string;
    sections: Array<{
      heading: string;
      paragraphs?: string[];
      items?: string[];
    }>;
    closingTitle: string;
    closingBody: string;
    readBlog: string;
    backHome: string;
    getPacto: string;
    readDocs: string;
  };
  blog: {
    title: string;
    description: string;
    heading: string;
    introduction: string;
    elsewhereHeading: string;
    externalTitle: string;
    externalDescription: string;
    externalAction: string;
  };
  mocks: {
    shared: MockShared;
    hero: MockHero;
    governance: MockGovernance;
    dm: MockDm;
  };
}