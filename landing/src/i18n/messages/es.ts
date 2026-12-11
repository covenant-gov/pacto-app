import type { LandingMessages } from '../types';

export const es = {
  locale: 'es',
  langSwitch: {
    label: 'EN',
    ariaLabel: 'Switch to English',
    targetLocale: 'en',
  },
  layout: {
    menu: 'Menú',
    skipToContent: 'Saltar al contenido',
    navProblem: 'Problema',
    navWhat: 'Qué es Pacto',
    navValues: 'Valores',
    navFeatures: 'Funciones',
    navDownload: 'Descargar',
    navHowItWorks: 'Cómo funciona',
    getPacto: 'Descargar Pacto',
    keywords:
      'Pacto, mensajería privada, cifrado de extremo a extremo, descentralizado, privacidad, mensajería segura, código abierto, sin metadatos, sin KYC, sin anuncios, gobernanza, nostr, ethereum, wargame',
    ogImageAlt:
      'Pacto: mensajería privada y gobernanza comunitaria. Tu comunidad. Tus reglas. Tus datos.',
    footerRights: '2026 Pacto. Todos los derechos reservados.',
    footerTagline: 'Tu comunidad. Tus reglas. Tus datos.',
    footerOwners: 'Ningún dueño, solo nosotros.',
    footerColPacto: 'Pacto',
    footerColElsewhere: 'Más',
    footerBlog: 'Blog',
    footerGithub: 'GitHub',
    footerYoutube: 'YouTube',
    footerFoss: 'Software libre · escritorio',
    readTheDocs: 'Leer la documentación',
  },
  theme: {
    switchToDark: 'Cambiar a modo oscuro',
    switchToLight: 'Cambiar a modo claro',
  },
  platform: {
    comingSoon: 'Próximamente',
    getPactoFor: 'Descargar Pacto para {os}',
    downloadFor: 'Descargar para {os}',
    downloadForYourOs: 'Descargar para tu sistema',
    showAllDownloads: 'Ver todas las descargas',
    hideAllDownloads: 'Ocultar descargas',
    platformNote: 'Disponible para Windows, macOS (Apple Silicon) y Linux',
    platformNoteUnavailable:
      'No pudimos cargar las versiones. Mira todas las versiones en GitHub.',
    noDownloads: 'No hay descargas disponibles',
    downloadLink: 'Descargar',
    yourOs: 'tu sistema',
    copyDesktopLink: 'Copiar enlace',
    copySuccess: 'Enlace copiado. Pégalo en un mensaje para ti.',
    copyFailure: 'No se pudo copiar. El enlace es github.com/covenant-gov/pacto-app/releases',
  },
  home: {
    title: 'Pacto',
    description:
      'Pacto es mensajería privada con gobernanza real: chats cifrados, propuestas en la cadena de bloques y tesoro compartido. Tu comunidad, tus reglas, tus datos.',
    heroKicker: 'Mensajería privada + gobernanza',
    heroPoster: 'Ningún dueño, solo nosotros.',
    heroPosterAccent: 'solo nosotros.',
    heroTranslation: '',
    heroTitle: 'Tu comunidad. Tus reglas. Tus datos.',
    heroTitleEm: 'Tus datos.',
    heroSub:
      'Pacto es mensajería privada con gobernanza real: pensado para que nadie lea tus mensajes, congele tus fondos ni cierre tu grupo.',
    howItWorks: 'Cómo funciona',
    problemEyebrow: 'Problema',
    problemTitle: 'No regales tus datos',
    problemBody:
      'La mayoría de herramientas para comunidades cambian comodidad por control. Tus chats, listas de integrantes y decisiones del grupo viven en servidores de otra persona, legibles, vendibles y a un cambio de política de desaparecer. Ese trato no sirve para grupos que necesitan organizarse en privado.',
    problemCloseLead: 'Pacto parte de otra idea:',
    problemCloseRest: 'el grupo es la institución, no un inquilino.',
    problemBoardYourGroup: 'Tu grupo',
    problemBoardTheirPlatform: 'Su plataforma',
    problemBoardRows: [
      { left: 'Chats', right: 'Legibles' },
      { left: 'Listas de integrantes', right: 'Vendibles' },
      { left: 'Decisiones del grupo', right: 'Revocables' },
    ],
    problemBoardStamp: 'A un cambio de política de desaparecer.',
    whatEyebrow: 'Qué es Pacto',
    whatTitle: 'Una herramienta de comunicación para tu comunidad',
    whatBody:
      'Pacto es infraestructura para comunidades que quieren mensajería cifrada, votaciones en la cadena de bloques y un tesoro compartido, sin intermediarios que tengan las llaves. Tú diriges el grupo; el protocolo lleva los mensajes y registra las decisiones.',
    whatAnatomy: [
      {
        label: 'Chat',
        title: 'Habla sin intermediarios.',
        body: 'Cifrado por defecto. Lo que dices se queda entre quienes están en la sala.',
      },
      {
        label: 'Propuestas',
        title: 'Lleva la pregunta al grupo.',
        body: 'Sin hilos enterrados, sin un admin que decida por todos.',
      },
      {
        label: 'Voto',
        title: 'Haz visible la decisión.',
        body: 'Cada decisión grande queda en cadena y es del grupo.',
      },
      {
        label: 'Tesoro',
        title: 'Manejen la plata juntos.',
        body: 'Recojan, gasten y auditen juntos, con las cuentas abiertas.',
      },
    ],
    movesTitle: 'Tres pasos y ya están organizados.',
    movesSub: 'Empiecen en pequeño. Mantengan su propia forma.',
    movesLink: 'Lee Cómo funciona →',
    movesSteps: [
      {
        title: 'Crea un escuad.',
        body: 'Ponle nombre, define las reglas e invita a las primeras personas.',
      },
      {
        title: 'Conversen y decidan.',
        body: 'Chateen en privado, escriban propuestas y voten cuando importa.',
      },
      {
        title: 'Mantengan los fondos a la vista.',
        body: 'Cada movimiento del tesoro queda a la vista del grupo.',
      },
    ],
    valuesEyebrow: 'Valores',
    valuesTitle: 'Esto es lo que defendemos',
    valuesBody: 'Cada vez que construimos algo nuevo en Pacto, partimos de estos principios.',
    valueCards: [
      {
        title: 'Privado por diseño, no por promesa.',
        body: 'El cifrado de extremo a extremo y los grupos con metadatos protegidos mantienen las conversaciones entre integrantes, no en un servidor que se pueda minar o solicitar por subpoena.',
      },
      {
        title: 'Resistente al apagón: nadie tiene el interruptor.',
        body: 'Ningún anfitrión central puede congelar tu comunidad. Los relés y el estado en cadena mantienen viva la coordinación aunque un operador se caiga.',
      },
      {
        title: 'Gobernado por ti: cada decisión grande, en cadena y visible.',
        body: 'Las propuestas y votaciones quedan en cadena para que la autoridad sea explícita, auditable y del grupo, no escondida en un panel de administración.',
      },
      {
        title: 'Hecho para hacer cosas, no para especular.',
        body: 'Pacto es infraestructura para organizarse y gobernar juntos. No es un juego de tokens ni una granja de engagement.',
      },
    ],
    featuresEyebrow: 'Funciones',
    featuresTitle: 'Usa Pacto para lo que de verdad te importa',
    featuresVideoAria: 'Marcador de posición de video',
    featureCards: [
      {
        title: 'Chat cifrado de extremo a extremo',
        body: 'Los mensajes directos y los canales de grupo se mantienen privados entre participantes, con cifrado por defecto, no como modo opcional.',
      },
      {
        title: 'Propuestas y votaciones en cadena',
        body: 'Las decisiones del grupo se proponen, votan y registran en cadena para que los resultados sean duraderos y difíciles de reescribir después.',
      },
      {
        title: 'Tesoro transparente',
        body: 'Los fondos compartidos se mueven con reglas visibles e historial en cadena, para que la comunidad vea qué se autorizó y qué se gastó.',
      },
      {
        title: 'Resistencia a la censura, integrada',
        body: 'Sin un solo servidor central que secuestre tu grupo, apagar un operador no borra la comunidad.',
      },
    ],
    downloadEyebrow: 'Descargar Pacto',
    downloadTitle: 'Empieza a usar Pacto hoy',
    downloadBody:
      'Ya disponible en macOS (Apple Silicon), Linux y Windows. También puedes tomar el código fuente y compilarlo tú mismo.',
    downloadNote: 'Por ahora solo para escritorio. Todavía no hay app móvil.',
    downloadBuildFromSource: 'Compilar desde el código',
    downloadPhoneEyebrow: '¿Estás en el celular?',
    downloadPhoneTitle: 'Envíate el enlace de escritorio.',
    downloadMacArch: 'Apple Silicon',
    downloadWinArch: 'Escritorio · x64',
    downloadLinuxArch: 'AppImage · .deb',
    resourcesTitle: 'Todo lo que necesitas para empezar',
    resourcesBody:
      'Desde la configuración hasta los flujos de gobernanza y la gestión del tesoro, la documentación te guía en cada parte de Pacto para que no adivines.',
    readDocs: 'Leer la documentación',
    wargame: 'Wargame',
    trustTitle: 'La confianza es estructura, no eslogan.',
    trustSub: 'No tienes que creernos a ciegas.',
    trustCards: [
      {
        title: 'Código abierto',
        body: 'Lee el código y los commits. Mira lo que la app hace de verdad.',
        linkLabel: 'covenant-gov/pacto-app',
      },
      {
        title: 'Compilaciones firmadas',
        body: 'Descarga desde la página oficial y verifica la firma antes de instalar.',
        linkLabel: 'Verificar una versión',
      },
      {
        title: 'Ningún servidor central que confiscar',
        body: 'Los chats viajan por relés independientes de Nostr; las reglas y los fondos viven en Ethereum. Tu grupo no depende de que un servidor siga siendo amable.',
      },
    ],
    trustBlogCallout: 'Conoce más en nuestro blog',
    faqTitle: 'Preguntas antes de mudar a tu grupo.',
    faqItems: [
      {
        question: '¿Pacto es gratis?',
        answer:
          'Sí. Pacto es software libre y de código abierto. Gratis para usar, para leer y para modificar. Sin letra pequeña.',
      },
      {
        question: '¿Dónde viven los mensajes?',
        answer:
          'En Nostr, una red abierta de relés independientes. Los mensajes van cifrados de extremo a extremo: las llaves las tienen quienes conversan, no una empresa.',
      },
      {
        question: '¿Necesito cripto para empezar?',
        answer:
          'No. Pones un PIN, reclamas tu nombre de usuario y las acciones elegibles tienen gas patrocinado.',
        gasLink: 'Así funciona el gas gratis',
      },
      {
        question: '¿Y en el celular?',
        answer:
          'Todavía no. Por ahora Pacto es solo para escritorio: macOS (Apple Silicon), Windows y Linux.',
      },
      {
        question: '¿Mi grupo lo puede usar en español?',
        answer: 'Sí. Aquí el español es un idioma principal, no una traducción de último momento.',
      },
      {
        question: '¿Es un proyecto de tokens?',
        answer:
          'No. Pacto es para mensajería privada, gobernanza real y fondos compartidos. No es un juego de especulación.',
      },
    ],
  },
  howItWorks: {
    title: 'Cómo funciona · Pacto',
    description:
      'Cómo Pacto une Nostr y Ethereum, cómo un grupo puede cambiar a su capitán con un motín y cómo Pacto paga tu gas.',
    heading: 'Cómo funciona',
    heroKicker: 'Pacto',
    lede:
      'Pacto usa dos redes. Tus chats van por Nostr y se mantienen privados. Las reglas de tu grupo y su dinero compartido viven en Ethereum, donde cualquiera puede revisarlos. Con una sola frase de recuperación obtienes una llave para cada red, y las dos llaves se respaldan entre sí. Si tu grupo se queda pequeño para su primer líder, la tripulación puede votar para sacarlo. Después de reclamar un nombre de usuario, Pacto paga tus costos de transacción, así que no necesitas comprar criptomonedas para empezar.',
    tocLabel: 'En esta página',
    toc: ['Nostr y Ethereum', 'Cambiar de líder', 'Gas gratis'],
    bindingEyebrow: 'Una identidad en dos redes',
    bindingHeading: 'Cómo Pacto une Nostr y Ethereum',
    twoNetworksTitle: 'Dos redes, dos trabajos',
    nostrP1:
      '<strong>Nostr</strong> es una red abierta para enviar mensajes. Servidores independientes, llamados relés (<em>relays</em>), pasan los mensajes de uno a otro, y ninguna empresa los controla. Pacto usa Nostr para los chats y los grupos. Es difícil censurarlos y difícil leerlos en secreto.',
    ethP1:
      '<strong>Ethereum</strong> es una cadena de bloques (<em>blockchain</em>) pública. Piénsala como un registro compartido que cualquiera puede leer y que nadie puede modificar a escondidas. Allí quedan anotados votos, permisos y saldos. Pacto usa Ethereum para tres cosas: la <strong>gobernanza</strong> (cómo decide el grupo), el <strong>control de acceso</strong> (quién puede hacer qué) y las <strong>finanzas</strong> (el dinero compartido del grupo). Cualquiera puede revisar esas reglas y esos saldos.',
    governTitle: '¿Qué puede gobernar un grupo?',
    governP1:
      'En la mayoría de las herramientas de DAO, gana la votación quien tiene más tokens, y lo único que se vota es el tesoro. (Una DAO es un grupo en línea que toma decisiones mediante votaciones en la cadena de bloques.) Eso sirve, pero es una idea muy limitada de gobernanza. Con Pacto también puedes gobernar quién hace parte del grupo, qué roles tiene cada persona y qué puede hacer en la app.',
    governIntro: 'Un grupo de Pacto puede gobernar tres cosas:',
    governPeople:
      '<strong>Personas.</strong> Quién pertenece al grupo, quién tiene cada rol y cómo cambian esos roles.',
    governApp:
      '<strong>La app.</strong> Lo que cada integrante puede hacer en la app depende de reglas de acceso en Ethereum. Si el grupo cambia las reglas, la app cambia con ellas.',
    governAssets:
      '<strong>Activos.</strong> El tesoro del grupo y otros recursos compartidos siguen las mismas reglas que las personas que los usan.',
    governP2:
      'La mayoría de los grupos en línea se reúnen en servidores que son de una empresa, y esa empresa pone las reglas. En Pacto, el grupo pone las reglas de la app que usa para organizarse.',
    twoKeysTitle: 'Dos llaves, una persona',
    twoKeysP1:
      'En Nostr actúas con una <strong>llave de Nostr</strong>. En Ethereum actúas con una <strong>llave de Ethereum</strong>. Una llave es un secreto que te permite firmar acciones como tú. La app de Pacto crea las dos llaves a partir de una sola <strong>frase de recuperación</strong>, la lista de palabras que respalda tu cuenta. Solo tienes que guardar una cosa.',
    twoKeysP2:
      'Eso sí, las dos redes no se conocen. Por sí solas, no pueden saber que una identidad de chat y una cuenta de Ethereum son de la misma persona. Pacto resuelve esto uniendo las dos llaves.',
    signTitle: 'Cada llave firma a la otra',
    signP1:
      '<strong>Firmar</strong> es usar una llave privada para crear una prueba de que la controlas. La prueba no revela la llave.',
    signP2:
      'En la app, tu llave de Nostr firma un mensaje que dice que controlas una llave de Ethereum específica. Tu llave de Ethereum firma otro mensaje que dice que controlas esa llave de Nostr. Cuando cada llave respalda a la otra, cualquiera puede comprobar que la identidad de chat y la cuenta de Ethereum son de la misma persona. A esto lo llamamos <strong>identidad entre redes</strong>: chateas en privado por Nostr y participas en la gobernanza en Ethereum, como una sola persona.',
    govEyebrow: 'Construido sobre Hats Protocol',
    govHeading: 'Un liderazgo que puede cambiar',
    govP1:
      '<strong>Pacto Gov</strong> es el sistema de gobernanza de Pacto. Funciona como un barco pirata, con un <strong>capitán</strong> (<em>Captain</em>) y una <strong>tripulación</strong> (<em>Crew</em>). También puedes verlo como una startup, con un fundador y quienes contribuyen. Un líder claro ayuda a que un grupo nuevo avance rápido, y por eso Pacto empieza así a propósito.',
    govP2:
      'Los grupos cambian a medida que crecen. Lo que funciona con cinco personas muchas veces deja de funcionar con cincuenta. La mayoría de las organizaciones no tiene una forma en la cadena de bloques de cambiar quién manda.',
    govP3:
      'Pacto tiene el <strong>motín</strong>. Un motín se aprueba cuando los votos a favor llegan al 51 % de la instantánea. Quien lidera siempre puede ser reemplazado.',
    twoPartyTitle: 'El sistema de dos partes',
    twoPartyIntro: 'El capitán y la tripulación tienen, cada uno, poderes sobre el otro:',
    twoPartyList: [
      'El capitán elige a la tripulación.',
      'El capitán y la tripulación pueden hacer propuestas.',
      'La tripulación vota las propuestas y los gastos del tesoro. Para que una votación valga se necesita un <strong>quórum</strong>, que es el mínimo de la tripulación que tiene que participar.',
      'El capitán puede aprobar o vetar lo que apruebe la tripulación.',
      'La tripulación puede amotinarse contra el capitán.',
    ],
    twoPartyClose: 'Todo esto ocurre dentro de un mismo árbol de Hats.',
    treeTitle: 'Un solo árbol para personas y contratos',
    treeP1:
      'Hats Protocol organiza los roles en un árbol. En Pacto puedes ver en una misma pantalla toda la estructura de gobernanza y a las personas que hacen parte de ella. El árbol muestra el top hat (el sombrero raíz), el tesoro, el <em>quartermaster</em> (que administra la lista de la tripulación), el motín, el capitán y la tripulación.',
    treeP2:
      'En Hats, un rol se llama sombrero (<em>hat</em>), y quien lo tiene puesto es su portador (<em>wearer</em>). Un portador puede ser una persona, con su identidad de Ethereum vinculada. También puede ser un contrato inteligente, como el Treasury Safe, el módulo de Mutiny o el Quartermaster. Personas y contratos usan el mismo árbol y las mismas reglas.',
    hatsAlt:
      'Explorador del árbol de Hats que muestra el Top hat con el Safe de tesorería, la Autoridad del tesoro, el Contramaestre con los portadores de la tripulación, y el módulo de Motín encima del Capitán y el administrador del escuad (Squad Admin)',
    hatsCaption:
      'El árbol de Hats lista cada rol, quién lo lleva y qué contratos intervienen. Personas y contratos inteligentes aparecen en el mismo organigrama, en Ethereum.',
    treeClose:
      'El sombrero de capitán no tiene que quedarse con una sola persona. Cuando el capitán es una persona, el sombrero está en una <strong>EOA</strong> (cuenta de propiedad externa, es decir, una billetera normal que controla una persona). La tripulación puede reemplazar esa cuenta por otra persona, por una <strong>multifirma</strong> (una billetera que necesita la aprobación de varias personas para cada acción) o por cualquier otro contrato inteligente. El sombrero de capitán puede pasar a la cuenta en la cadena de bloques que la tripulación elija.',
    gasEyebrow: 'EIP-7702 · billetera integrada',
    gasHeading: 'Gas gratis para los integrantes',
    gasP1:
      'El <strong>gas</strong> es la tarifa que cobra Ethereum por procesar una transacción. Se paga en ETH. En Pacto, tú no lo pagas después de reclamar un nombre de usuario.',
    gasPin:
      'Abre Pacto, define un <strong>PIN</strong> y listo. La app crea tu llave de <strong>Nostr</strong> y tu llave de <strong>Ethereum</strong> en tu dispositivo y las cifra ahí mismo. Esta billetera integrada funciona en las dos redes. No necesitas una extensión del navegador ni nada de ETH para empezar.',
    gasUsername:
      'Después reclamas un <strong>nombre de usuario</strong> único. Al reclamarlo se crea (<em>mint</em>) un NFT, un token único, en tu cuenta. Ese NFT es tu <strong>pase de gas</strong>: tenerlo te hace elegible para el <strong>patrocinio de gas</strong>. Con él, muchas acciones de Pacto se ejecutan sin que tengas ETH, incluidas las acciones en los contratos del árbol de Hats de tu grupo.',
    gasPoolsIntro: 'Dos fondos pagan las acciones patrocinadas:',
    gasPoolApp:
      'El <strong>fondo de toda la app</strong> cubre el registro inicial y las acciones del protocolo.',
    gasPoolSquad:
      'Cada <em>escuad</em> (un grupo de Pacto) puede crear su propio <strong>patrocinador de escuad</strong>, para que el grupo pague el gas de sus integrantes.',
    gasEip:
      'Los dos fondos usan la cuenta personalizada de Pacto con <strong>EIP-7702</strong>. EIP-7702 es una función de Ethereum que permite que una cuenta normal ejecute código de contrato inteligente. Gracias a eso, la misma llave que ya tienes puede enviar <strong>UserOps</strong> patrocinadas, que son solicitudes de transacción que paga un patrocinador.',
    gasNostr:
      'Pacto puede costear un fondo de gas porque los chats corren en <strong>Nostr</strong>, una red de relés independientes, y no en la nube de una empresa. Pacto no paga una flota de servidores del tamaño de Discord o Slack para mantener tus chats. Eso deja margen en el presupuesto para pagar el gas en la cadena de bloques, y así quienes organizan un grupo pueden empezar a gobernar de inmediato.',
    gasSponsor:
      'Si algún día el equipo principal de Pacto deja de recargar el fondo de toda la app, los escuads igual pueden crear su propio patrocinador desde la app y mantener activos a sus integrantes. El patrocinio es una función normal de la app, y cualquier escuad puede manejarlo.',
    gasClose:
      'Una app con gobernanza también puede ser fácil de usar si nunca has tocado criptomonedas. Defines un PIN, tus llaves se quedan en tu dispositivo, eliges un nombre de usuario y Pacto paga el gas.',
    closingTitle: 'Próximos pasos',
    closingBody:
      'Esas son las ideas principales. Para la configuración y los detalles para desarrolladores, consulta la documentación en GitHub. Para probar la app, descarga Pacto.',
    readBlog: 'Leer el blog',
    backHome: '← Volver a Pacto',
    diagrams: {
      twoNetworks: {
        ariaLabel:
          'Nostr se encarga del chat privado. Ethereum se encarga de la gobernanza, el control de acceso y las finanzas.',
        nostrLabel: 'Nostr',
        nostrRole: 'Red abierta de mensajes',
        nostrOutcome: 'Chat privado',
        ethLabel: 'Ethereum',
        ethRole: 'Registro público que no se puede editar',
        stack: ['Gobernanza', 'Control de acceso', 'Finanzas'],
        caption:
          'Nostr lleva tus chats. Ethereum registra cómo decide el grupo, quién puede hacer qué y de quién son los fondos compartidos.',
      },
      mutualBind: {
        ariaLabel:
          'Tu llave de Nostr y tu llave de Ethereum firman, cada una, un mensaje que dice que controlas la otra. Juntas forman una identidad entre redes.',
        nostrKey: 'Llave de Nostr',
        nostrHint: 'Tu identidad de chat',
        ethKey: 'Llave de Ethereum',
        ethHint: 'Tu identidad de gobernanza',
        arrowTop: 'firma: controlo esta llave de Ethereum',
        arrowBottom: 'firma: controlo esta llave de Nostr',
        stepNostr: 'La llave de Nostr firma: «Controlo esta llave de Ethereum»',
        stepEth: 'La llave de Ethereum firma: «Controlo esta llave de Nostr»',
        resultLabel: 'Identidad entre redes',
        resultBody: 'Chat privado en Nostr · gobernanza en Ethereum',
        caption:
          'Firmar demuestra que controlas una llave sin revelarla. Cuando cada llave respalda a la otra, las dos redes apuntan a la misma persona.',
      },
      twoParty: {
        ariaLabel:
          'El capitán elige a la tripulación. El capitán y la tripulación pueden hacer propuestas. La tripulación vota y se necesita quórum. El capitán puede aprobar o vetar. La tripulación puede amotinarse contra el capitán.',
        captainName: 'Capitán',
        captainHint: 'Fundador o líder',
        crewName: 'Tripulación',
        crewHint: 'Quienes contribuyen',
        edges: [
          'El <span class="edge-from">capitán</span> elige a la <span class="edge-to">tripulación</span>',
          'El <span class="edge-from">capitán</span> y la <span class="edge-from">tripulación</span> pueden hacer <span class="edge-to">propuestas</span>',
          'La <span class="edge-from">tripulación</span> vota las <span class="edge-to">propuestas y el tesoro</span> (se necesita quórum)',
          'El <span class="edge-from">capitán</span> puede <span class="edge-to">aprobar o vetar</span>',
        ],
        mutinyLineHtml:
          'La <span class="edge-from">tripulación</span> puede hacer un <strong class="edge-mutiny">motín</strong> contra el <span class="edge-to">capitán</span>',
        resultLabel: 'Al capitán siempre se le puede reemplazar',
        resultBody:
          'Un grupo nuevo necesita un capitán al principio. Cuando la comunidad ya no cabe en ese esquema, la tripulación puede usar el motín para elegir a otro.',
        caption:
          'Dentro de un mismo árbol de Hats, el capitán y la tripulación se vigilan entre sí. Si el liderazgo deja de servirle al grupo, la tripulación puede reemplazarlo con un motín.',
      },
      gas: {
        ariaLabel:
          'Definir un PIN crea tus llaves en tu dispositivo. Reclamar un nombre de usuario crea un NFT, tu pase de gas, que te hace elegible para el patrocinio de gas. Las acciones patrocinadas se pagan con el fondo de toda la app o con el fondo de un escuad, usando EIP-7702.',
        step1Title: 'Define un PIN',
        step1Body: 'Tus llaves de Nostr y de Ethereum se crean en tu dispositivo y se cifran',
        step2Title: 'Reclama un nombre de usuario',
        step2Body: 'Se crea un NFT, tu pase de gas, que te hace elegible para gas gratis',
        step3Title: 'Actúa',
        step3Body: 'EIP-7702 patrocina el gas de las acciones elegibles de Pacto',
        tierGlobalLabel: 'Fondo de toda la app',
        tierGlobalBody: 'Paga por los integrantes elegibles y las acciones del protocolo',
        tierSquadLabel: 'Fondo del escuad',
        tierSquadBody: 'Cada escuad puede crear su propio patrocinador desde la app',
        caption:
          'Obtienes una billetera que funciona en las dos redes, y las acciones patrocinadas se pagan del fondo de toda la app o del fondo del escuad. Nunca tienes que comprar ETH para empezar.',
      },
    },
  },
  wargame: {
    title: 'Wargame · Pacto',
    description:
      'Reglas del modo war-game de Pacto: mismo protocolo de gobernanza, tiempos acelerados, solo Sepolia.',
    heading: 'Wargame',
    lede:
      'Practica Pacto Gov en la red de prueba Sepolia. Usa las mismas reglas que la gobernanza real, pero los temporizadores son más cortos y nada de lo que hagas aquí afecta a un grupo real.',
    sections: [
      {
        heading: 'Mismo protocolo, no la pila en producción',
        paragraphs: [
          'El modo war-game ejecuta la misma gobernanza en cadena que producción. <strong>No</strong> reemplaza la gobernanza real. La práctica vive en <strong>WarGameRegistry</strong>. Producción sigue en <strong>NavePirataRegistry</strong>, la ranura “Deployed” del Launchpad y el singleton <code>pacto_gov</code>.',
          'Si inicias una nueva partida de práctica, la anterior termina. Tu tesoro y capitán reales siguen igual.',
        ],
      },
      {
        heading: 'Dos canales',
        items: [
          '<code>squad-dashboard</code>: gobernanza y tesoro reales.',
          '<code>squad-wargame</code>: centro de juego. Aparece después del primer despliegue war-game y se mantiene como fila virtual (no es un grupo de chat aparte).',
        ],
      },
      {
        heading: 'Tiempos',
        items: [
          '<strong>Predeterminado war-game:</strong> 5 minutos para el retraso de cambio de tripulación y la expiración de propuestas. Personalizable hasta 1 minuto.',
          '<strong>Predeterminado producción:</strong> 7 días para ambos.',
          'Esas dos perillas también fijan la expiración del motín y la expiración de baja de tripulación al desplegar.',
        ],
      },
      {
        heading: 'Votos de la tripulación (Treasury Authority)',
        paragraphs: [
          'Las propuestas del tesoro usan uno de dos modos de voto de la tripulación. Puedes cambiarlos en la app; cambiar de modo es en sí una propuesta de dos cuerpos.',
        ],
        items: [
          '<strong>Mayoría (51 %):</strong> aprueba cuando 2 × votos a favor &gt; instantánea. La abstención cuenta en contra.',
          '<strong>Quórum (30 % por defecto):</strong> aprueba cuando al menos esa fracción de la instantánea vota <em>y</em> los votos a favor superan a los en contra.',
        ],
      },
      {
        heading: 'Lo que el interruptor no cambia',
        items: [
          'Un <strong>motín</strong> siempre es el 51 % de la instantánea, independiente del interruptor de modo de voto del Treasury Authority. No hay retraso extra de votación, así que se ejecuta en cuanto los votos a favor llegan al 51 %. <strong>Sí expira</strong> después de la ventana de expiración de propuestas (5 minutos en war-game, 7 días en producción). Después del plazo, cualquiera puede expirar un motín atascado para que una ronda fallida no bloquee el escuad.',
          'La <strong>baja liderada por la tripulación</strong> siempre es quórum de votos emitidos en Quartermaster, independiente del interruptor del Treasury Authority.',
        ],
      },
      {
        heading: 'Cómo funciona una ronda',
        items: [
          'Solo Sepolia. La gobernanza real puede usar cualquier red configurada.',
          'Una pila war-game activa a la vez.',
          'Retira y vuelve a desplegar las veces que quieras.',
          'Cualquier integrante puede iniciar. Quien inicia es capitán de la ronda.',
          'Después del despliegue, el capitán puede aleatorizar desde Mutiny (Gobernanza → Capitán).',
          'Ciclo típico: iniciar, proponer, votar, motín si necesitas un capitán nuevo. El video, si lo usas, queda fuera de banda.',
        ],
      },
    ],
    closingTitle: 'Próximos pasos',
    closingBody:
      'Esas son las ideas principales. Para la configuración y el detalle para desarrolladores, usa la documentación en GitHub. Para probar la app, descarga Pacto.',
    readBlog: 'Leer el blog',
    backHome: '← Volver a Pacto',
    getPacto: 'Descargar Pacto',
    readDocs: 'Leer la documentación',
  },
  blog: {
    title: 'Blog · Pacto',
    description:
      'Noticias e ideas de Pacto: comunicación privada, gobernanza comunitaria y las personas que moldean el proyecto.',
    heading: 'El blog de Pacto',
    introduction: 'Actualizaciones, ideas e invitaciones para ayudar a dar forma a Pacto.',
    elsewhereHeading: 'Más de Pacto',
    externalTitle: 'Building the Network-State Substrate',
    externalDescription:
      'Las ideas detrás de Pacto: conectar comunicación privada con gobernanza comunitaria.',
    externalAction: 'Leer en Substack',
  },
  mocks: {
    shared: {
      live: 'En vivo',
      wargame: 'Wargame',
      tabStatus: 'Estado',
      tabGovernance: 'Gobernanza',
      tabTreasury: 'Tesorería',
      tabCrew: 'Equipo',
      e2e: 'Cifrado de extremo a extremo',
      captionNightWatch: 'Mock ilustrativo · tema Night Watch',
    },
    hero: {
      aria:
        'Mock ilustrativo de la app de escritorio Pacto en el tema Slate: el canal de gobernanza del escuad Huerta Común en modo Wargame, con una propuesta abierta para hacer la asamblea del barrio cada primer jueves y integrantes comentándola.',
      crumbSquad: 'Huerta Común',
      crumbChannel: 'Gobernanza',
      searchHint: 'Ctrl+K',
      bellCount: '3',
      railLabel: 'Pacto',
      squadName: 'Huerta Común',
      chanAnnouncements: '# anuncios',
      chanAnnouncementsBadge: '2',
      chanGovernance: '# gobernanza',
      chanGeneral: '# general',
      chanSeeds: '# semillas',
      createChannel: '+ Crear canal',
      partnerSquads: 'Escuads asociados',
      pairWithSquad: '+ Vincular con escuad…',
      title: '# gobernanza',
      meta1: 'Activo · Sepolia · Ronda 3',
      meta2: 'Retraso: 5 minutos · Modo: Wargame',
      proposalTag: 'Propuesta 14 · abierta',
      proposalTitle: 'Hacer la asamblea del barrio cada primer jueves',
      votesFor: 'a favor',
      votesAgainst: 'en contra',
      timeLeft: '4 min restantes',
      voteAgainst: 'Votar en contra',
      voteFor: 'Votar a favor',
      msg1Name: 'Lucía',
      msg1Time: '09:12',
      msg1Body: 'Los jueves les quedan mejor al turno de la noche.',
      msg2Name: 'Mateo',
      msg2Time: '09:15',
      msg2Body: 'Voté a favor. Yo llevo la lista ✍️',
      composer: 'Mensaje #gobernanza',
      enterToSend: 'Enter para enviar',
      caption1: 'Mock ilustrativo · tema Slate',
      caption2: 'Basado en la app con la nueva marca (compilación de desarrollo)',
    },
    governance: {
      aria:
        'Mock ilustrativo Night Watch de la pestaña Gobernanza en Pacto: un árbol de Hats con el Top hat en el Safe de tesorería, y los roles Autoridad del tesoro, Contramaestre y Motín encima del Equipo y el Capitán.',
      title: '# squad-wargame',
      meta: 'Activo · Sepolia · Ronda 3 · Retraso: 5 minutos',
      topHatName: 'Top hat',
      topHatWearer: 'Safe de tesorería',
      of1: '1 de 1',
      taName: 'Autoridad del tesoro',
      taWearer: 'Autoridad del tesoro',
      submitProposal: 'Enviar propuesta',
      voteMode: 'Modo de voto',
      qmName: 'Contramaestre',
      qmWearer: 'Contramaestre',
      proposeOffboard: 'Proponer baja',
      mutinyName: 'Motín',
      mutinyWearer: 'Módulo de motín',
      startMutiny: 'Iniciar motín',
      crewName: 'Equipo',
      crewWearer: 'Equipo',
      crewCount: '24',
      captainName: 'Capitán',
      captainWearer: 'Lucía',
      caption2: 'Pestaña Gobernanza, árbol de Hats',
    },
    dm: {
      aria:
        'Mock ilustrativo Night Watch de los mensajes directos de la app de escritorio Pacto: una lista de Amigos y una conversación cifrada con Ana sobre el turno del sábado.',
      crumbSection: 'Mensajes',
      crumbName: 'Ana',
      bellCount: '1',
      friends: 'Amigos',
      friendAna: 'Ana',
      friendMateo: 'Mateo',
      friendSofia: 'Sofía',
      threadTitle: 'Ana',
      msg1Name: 'Ana',
      msg1Time: '18:02',
      msg1Body: '¿Puedes cubrir el turno de la despensa el sábado?',
      msg2Name: 'Tú',
      msg2Time: '18:05',
      msg2Body: 'Sí, yo lo tomo. Nos vemos a las 9.',
      composer: 'Mensaje Ana',
    },
  },
} satisfies LandingMessages;