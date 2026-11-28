export type Lang = 'ar' | 'en';

export interface SpotlightFeature {
  id: 'schedule' | 'profile' | 'certificate' | 'discover';
  title: string;
  desc: string;
  badge: string;
}

export interface Strings {
  brand: string;
  setupLabel: string;
  steps: {
    welcome: string;
    options: string;
    installing: string;
    complete: string;
  };
  footerTrustPill: string;
  welcomeTitleFresh: string;
  welcomeSubFresh: string;
  welcomeTitleUpgrade: string;
  welcomeSubUpgrade: string;
  dataPreservedBadge: string;
  installedVersionLabel: string;
  newVersionLabel: string;
  quickInstallBtn: string;
  expressUpgradeBtn: string;
  customizeBtn: string;
  highlights: Array<{ id: 'schedule' | 'profile' | 'certificate'; title: string; desc: string }>;
  optionsTitle: string;
  optionsSub: string;
  installFolderLabel: string;
  browseBtn: string;
  requiredSpaceLabel: string;
  availableSpaceLabel: string;
  lowSpaceWarn: string;
  optDesktop: string;
  optDesktopSub: string;
  optStartMenu: string;
  optStartMenuSub: string;
  optStartup: string;
  optStartupSub: string;
  optClean: string;
  optCleanSub: string;
  optCleanConfirmBadge: string;
  backBtn: string;
  installNowBtn: string;
  installingTitle: string;
  installingSub: string;
  phaseLabels: Record<string, string>;
  filesLabel: string;
  speedLabel: string;
  etaLabel: string;
  cancelBtn: string;
  cancellingBtn: string;
  installFailedTitle: string;
  retryBtn: string;
  carouselHeading: string;
  carouselSlides: SpotlightFeature[];
  completeTitleFresh: string;
  completeTitleUpgrade: string;
  completeSub: string;
  installedAtLabel: string;
  dataSafeNote: string;
  launchBtn: string;
  closeBtn: string;
  secondsShort: string;
}

export const COPY: Record<Lang, Strings> = {
  ar: {
    brand: 'كويستا',
    setupLabel: 'تثبيت ويندوز',
    steps: {
      welcome: 'الترحيب',
      options: 'تخصيص المسار',
      installing: 'جاري التثبيت',
      complete: 'جاهز للانطلاق',
    },
    footerTrustPill: 'تثبيت محلي آمن بدون صلاحيات مسؤول',
    welcomeTitleFresh: 'مكتبة Steam الخاصة بك، بنظام تختيم حي',
    welcomeSubFresh:
      'رتّب ألعابك في جدول تختيم واضح، اعرف كم ساعة متبقية لكل لعبة تلقائياً، وشارك إنجازاتك بأجمل صورة.',
    welcomeTitleUpgrade: 'ترقية سريعة لإصدار أحدث من كويستا',
    welcomeSubUpgrade:
      'سيتم تحديث التطبيق خلال ثوانٍ مع الحفاظ الكامل على جدول تختيمك وبياناتك وإعداداتك.',
    dataPreservedBadge: 'بياناتك وتختيماتك محفوظة بالكامل',
    installedVersionLabel: 'الإصدار المثبّت',
    newVersionLabel: 'الإصدار الجديد',
    quickInstallBtn: 'تثبيت سريع',
    expressUpgradeBtn: 'ترقية سريعة',
    customizeBtn: 'تخصيص المسار',
    highlights: [
      {
        id: 'schedule',
        title: 'جدول تختيم ذكي لـ Steam',
        desc: 'يفصل جدولك المركّز عن كامل المكتبة مع حساب تواريخ الإنهاء من HLTB.',
      },
      {
        id: 'profile',
        title: 'مرآة بروفايل Steam طبق الأصل',
        desc: 'يعرض تصميم بروفايلك الشفاف وخلفياته مع استوديو تخصيص كامل.',
      },
      {
        id: 'certificate',
        title: 'شهادات تختيم فورية',
        desc: '5 قوالب فاخرة وتصدير 2× PNG جاهز للمشاركة خلال لحظات.',
      },
    ],
    optionsTitle: 'المسار وخيارات التثبيت',
    optionsSub: 'اضبط مكان التثبيت والاختصارات كما تفضّل قبل البدء.',
    installFolderLabel: 'مجلد التثبيت',
    browseBtn: 'تغيير...',
    requiredSpaceLabel: 'المطلوب ~260 MB',
    availableSpaceLabel: 'المتاح',
    lowSpaceWarn: 'المساحة الحرة منخفضة (يُفضّل توفر 500 MB على الأقل).',
    optDesktop: 'اختصار على سطح المكتب',
    optDesktopSub: 'وصول فوري لتطبيق كويستا بنقرة واحدة',
    optStartMenu: 'إضافة إلى قائمة ابدأ',
    optStartMenuSub: 'إظهار كويستا في قائمة ابدأ والبحث السريع',
    optStartup: 'التشغيل مع بدء ويندوز',
    optStartupSub: 'يعمل بهدوء في شريط النظام لتسجيل جلسات اللعب تلقائياً',
    optClean: 'تثبيت نظيف (تصفير البيانات المحلية)',
    optCleanSub: 'يمسح قاعدة البيانات والإعدادات المحفوظة في AppData\\Questa للبدء من الصفر',
    optCleanConfirmBadge: 'سيتم حذف البيانات السابقة',
    backBtn: 'رجوع',
    installNowBtn: 'بدء التثبيت',
    installingTitle: 'جاري تجهيز كويستا...',
    installingSub: 'يتم فك الملفات وتهيئة الاختصارات بأقصى سرعة.',
    phaseLabels: {
      runtime: 'تجهيز نواة التطبيق',
      bundle: 'استخراج حزمة كويستا',
      assets: 'تثبيت الخطوط والموارد',
      shortcuts: 'إنشاء الاختصارات النهائية',
    },
    filesLabel: 'الملفات',
    speedLabel: 'السرعة',
    etaLabel: 'المتبقي',
    cancelBtn: 'إلغاء',
    cancellingBtn: 'جاري الإلغاء...',
    installFailedTitle: 'تعذّر إكمال التثبيت',
    retryBtn: 'إعادة المحاولة',
    carouselHeading: 'ماذا ينتظرك داخل كويستا',
    carouselSlides: [
      {
        id: 'schedule',
        badge: 'أوقات HLTB',
        title: 'اعرف متى ستنهي كل لعبة بدقة',
        desc: 'يطرح ساعات لعبك الفعلية على Steam من أوقات HowLongToBeat ويحسب تاريخ الإنهاء تلقائياً.',
      },
      {
        id: 'profile',
        badge: 'مرآة Steam',
        title: 'بروفايل Steam الشفاف بكامل تفاصيله',
        desc: 'خلفيات كاملة ثابتة أو متحركة، معارض فنية، واستوديو تخصيص فوري دون تعقيد.',
      },
      {
        id: 'certificate',
        badge: 'استوديو الشهادات',
        title: 'وثّق كل تختيمة كبطاقة مجلات فاخرة',
        desc: 'اختر من 5 قوالب و3 مقاسات (16:9، 1:1، ستوري) وصدّرها بدقة 2× PNG بضغطة زر.',
      },
      {
        id: 'discover',
        badge: 'مركز الاستكشاف',
        title: 'تخلّص من حيرة اختيار اللعبة القادمة',
        desc: 'فرز سريع بالسحب، عجلة المزاج، وبطولة ثنائية لاختيار تختيمتك التالية بمتعة.',
      },
    ],
    completeTitleFresh: 'أصبح كويستا جاهزاً للانطلاق',
    completeTitleUpgrade: 'تم تحديث كويستا بنجاح',
    completeSub: 'كل شيء مكتمل الآن — شغّل التطبيق وابدأ رحلة التختيم القادمة.',
    installedAtLabel: 'تم التثبيت في',
    dataSafeNote: 'بياناتك وجدول تختيمك وإعداداتك محفوظة بأمان تام.',
    launchBtn: 'تشغيل كويستا الآن',
    closeBtn: 'إغلاق',
    secondsShort: 'ث',
  },
  en: {
    brand: 'Questa',
    setupLabel: 'Windows Setup',
    steps: {
      welcome: 'Welcome',
      options: 'Customize',
      installing: 'Installing',
      complete: 'Ready',
    },
    footerTrustPill: 'Private per-user install · No admin prompts',
    welcomeTitleFresh: 'Your Steam Library, Alive & Scheduled',
    welcomeSubFresh:
      'Curate a focused completion queue, see exact remaining hours from HowLongToBeat, and celebrate every finished game.',
    welcomeTitleUpgrade: 'Ready to Upgrade Questa',
    welcomeSubUpgrade:
      'Your app files will update in seconds while keeping your schedule, notes, and settings completely intact.',
    dataPreservedBadge: 'Your data & schedule stay 100% safe',
    installedVersionLabel: 'Installed',
    newVersionLabel: 'Updating to',
    quickInstallBtn: 'Quick Install',
    expressUpgradeBtn: 'Express Upgrade',
    customizeBtn: 'Customize',
    highlights: [
      {
        id: 'schedule',
        title: 'Smart Steam Completion Schedule',
        desc: 'Focused Main + Side queue separated from your full library with live HLTB ETAs.',
      },
      {
        id: 'profile',
        title: '1:1 Transparent Steam Profile Mirror',
        desc: 'Full-bleed Steam backgrounds, artworks, and an A-to-Z live profile customizer.',
      },
      {
        id: 'certificate',
        title: 'Instant Completion Certificates',
        desc: '5 collector templates exported in crisp 2× HiDPI PNG ready to share anywhere.',
      },
    ],
    optionsTitle: 'Install Folder & Options',
    optionsSub: 'Choose your install folder and shortcuts before starting.',
    installFolderLabel: 'Destination Folder',
    browseBtn: 'Browse...',
    requiredSpaceLabel: 'Required ~260 MB',
    availableSpaceLabel: 'Available',
    lowSpaceWarn: 'Low free space detected (at least 500 MB recommended).',
    optDesktop: 'Desktop Shortcut',
    optDesktopSub: 'Launch Questa directly from your Windows Desktop',
    optStartMenu: 'Start Menu Entry',
    optStartMenuSub: 'Find Questa cleanly in Start Menu and Windows Search',
    optStartup: 'Launch on Windows Startup',
    optStartupSub: 'Starts quietly in the tray to track Steam play sessions automatically',
    optClean: 'Clean Install (Reset Local Data)',
    optCleanSub: 'Clears your saved database and preferences in AppData\\Questa to start fresh',
    optCleanConfirmBadge: 'Previous data will be cleared',
    backBtn: 'Back',
    installNowBtn: 'Install Now',
    installingTitle: 'Setting Up Questa...',
    installingSub: 'Streaming app files and configuring Windows shortcuts.',
    phaseLabels: {
      runtime: 'Preparing app runtime',
      bundle: 'Unpacking Questa bundle',
      assets: 'Installing fonts & resources',
      shortcuts: 'Creating shortcuts & registration',
    },
    filesLabel: 'Files',
    speedLabel: 'Speed',
    etaLabel: 'ETA',
    cancelBtn: 'Cancel',
    cancellingBtn: 'Cancelling...',
    installFailedTitle: 'Installation Stopped',
    retryBtn: 'Try Again',
    carouselHeading: 'Inside Questa',
    carouselSlides: [
      {
        id: 'schedule',
        badge: 'HLTB Time-to-Beat',
        title: 'Real Finish Dates From Your Playtime',
        desc: 'Subtracts your actual Steam hours from HowLongToBeat to project exact completion dates.',
      },
      {
        id: 'profile',
        badge: 'Steam Profile Mirror',
        title: 'Your Steam Profile, Styled 1:1',
        desc: 'Transparent glass layout, animated backgrounds, showcases, and live A-to-Z customization.',
      },
      {
        id: 'certificate',
        badge: 'Certificate Studio',
        title: 'Collector-Grade Completion Cards',
        desc: 'Pick from 5 templates and 3 ratios (16:9, 1:1, 9:16) and export crisp 2× HiDPI PNGs.',
      },
      {
        id: 'discover',
        badge: 'Discovery Hub',
        title: 'Beat Backlog Choice Paralysis',
        desc: 'Swipe Triage, Mood Wheel, and Head-to-Head Tournaments pick your next game effortlessly.',
      },
    ],
    completeTitleFresh: 'Questa is Ready to Launch',
    completeTitleUpgrade: 'Questa Updated Smoothly',
    completeSub: 'Everything is installed and configured. Launch Questa to start your next run.',
    installedAtLabel: 'Installed Location',
    dataSafeNote: 'Your completion schedule, database, and preferences are safely preserved.',
    launchBtn: 'Launch Questa',
    closeBtn: 'Close',
    secondsShort: 's',
  },
};
