// Bilingual content. English is the default; Arabic is the second language.
// Numbers describe product capabilities, never client counts.
export const LANGS = ['en', 'ar'];
export const DEFAULT_LANG = 'en';

export const UI = {
  en: {
    title: 'Trova org — Software that runs your organization',
    navProducts: 'Products', navWhy: 'Why us', navContact: 'Contact', navCta: 'Book a demo', langBtn: 'عربي', langLabel: 'Switch to Arabic',
    heroKicker: 'Four products, one world',
    heroTitleA: 'Software that', heroTitleB: 'runs your organization', heroTitleC: 'from day one',
    heroLead: 'Hospitals, training centers, multi-branch companies and entertainment screens — each gets a system built for it, on web, mobile, desktop and TV.',
    ctaExplore: 'Explore products', ctaTalk: 'Talk to us', scrollHint: 'Scroll to products',
    productsH: 'Pick the world that fits you', discover: 'Discover', demoFor: 'Request a demo',
    whyH: 'Why Trova org?',
    reelKicker: 'See it in action', reelH: 'Built for the people who run the place.', reelLead: 'Teams plan, decide and move faster when every number is in one place.', pause: 'Pause video', play: 'Play video',
    peopleKicker: 'In real life', peopleH: 'Real teams. Real work.', peopleLead: 'Doctors, trainers, finance teams and families use Trova every day. Hover or tap a story.', open: 'See product',
    stepsKicker: 'How we work', stepsH: 'From first call to go-live', faqH: 'Frequently asked questions',
    ctaBandH: 'Let’s build your organization’s next chapter.', ctaBandLead: 'One team, four products, built for the way you work.',
    footProducts: 'Products', footCompany: 'Company', footContact: 'Contact', capabilities: 'Capabilities',
    contactH: 'Ready to see it live?', contactLead: 'Send us your name and the product you care about, and we will set up a live demo on your own data.',
    whatsapp: 'WhatsApp', email: 'Email',
    fName: 'Name', fPhone: 'Mobile number', fProduct: 'Product', fMessage: 'Your message', fSubmit: 'Send on WhatsApp',
    fErr: 'Please enter your name.', fReady: 'Your message is ready — tap here to open WhatsApp',
    rights: 'All rights reserved', note: 'Screens shown are illustrations. Photos: Pexels.',
    waHello: 'Hello, I would like to know more about', waIam: 'Hello, my name is', waInterest: 'Interested in:', waPhone: 'My number:',
    shotPrefix: 'Illustrative screen: ',
  },
  ar: {
    title: 'Trova org — برمجيات تشغّل مؤسستك',
    navProducts: 'المنتجات', navWhy: 'ليه إحنا', navContact: 'تواصل', navCta: 'اطلب عرض', langBtn: 'EN', langLabel: 'Switch to English',
    heroKicker: 'أربع منتجات، عالم واحد',
    heroTitleA: 'برمجيات', heroTitleB: 'تشغّل مؤسستك', heroTitleC: 'من أول يوم',
    heroLead: 'مستشفيات، مراكز تدريب، شركات بفروع، وشاشات ترفيه: لكل واحد منهم نظام متصمم له، شغال على الويب والموبايل وسطح المكتب والتلفزيون.',
    ctaExplore: 'اكتشف المنتجات', ctaTalk: 'كلّمنا', scrollHint: 'انزل للمنتجات',
    productsH: 'اختار العالم اللي يناسبك', discover: 'اكتشف', demoFor: 'اطلب عرض',
    whyH: 'ليه Trova org؟',
    reelKicker: 'شوفه وهو شغال', reelH: 'متصمم للناس اللي بتدير المكان.', reelLead: 'الفرق بتخطط وتقرر وتتحرك أسرع لما كل الأرقام تبقى في مكان واحد.', pause: 'إيقاف الفيديو', play: 'تشغيل الفيديو',
    peopleKicker: 'في الواقع', peopleH: 'فرق حقيقية. شغل حقيقي.', peopleLead: 'أطباء ومدربين وفرق حسابات وعائلات بيستخدموا Trova كل يوم. مرّر أو اضغط على أي قصة.', open: 'شوف المنتج',
    stepsKicker: 'طريقة شغلنا', stepsH: 'من أول مكالمة لحد التشغيل', faqH: 'أسئلة شائعة',
    ctaBandH: 'يلا نبني الفصل الجاي لمؤسستك.', ctaBandLead: 'فريق واحد، أربع منتجات، متصممين على طريقة شغلك.',
    footProducts: 'المنتجات', footCompany: 'الشركة', footContact: 'تواصل', capabilities: 'الإمكانيات',
    contactH: 'جاهز تشوف النظام شغال؟', contactLead: 'ابعتلنا اسمك والمنتج اللي يهمك، ونرتب معاك عرض حي على بياناتك.',
    whatsapp: 'واتساب', email: 'بريد',
    fName: 'الاسم', fPhone: 'رقم الموبايل', fProduct: 'المنتج', fMessage: 'رسالتك', fSubmit: 'ابعت على واتساب',
    fErr: 'من فضلك اكتب اسمك.', fReady: 'الرسالة جاهزة — اضغط هنا لفتح واتساب',
    rights: 'كل الحقوق محفوظة', note: 'الشاشات المعروضة رسومات توضيحية. الصور: Pexels.',
    waHello: 'مرحباً، عاوز أعرف أكتر عن', waIam: 'مرحباً، أنا', waInterest: 'مهتم بـ:', waPhone: 'رقمي:',
    shotPrefix: 'شاشة توضيحية: ',
  },
};

export const PRODUCTS = [
  {
    id: 'hospital', photo: 'assets/video/hospital.webp', video: 'assets/video/hospital.mp4', alt: { en: 'A doctor reviewing patient records on a tablet', ar: 'طبيب بيراجع ملف مريض على التابلت' }, device: 'laptop',
    color: { primary: '#8DB9F0', secondary: '#E9E8F8', ink: '#2F6DB5' },
    en: {
      name: 'Trova Hospital', kicker: 'For hospitals & medical centers', tagline: 'Your entire hospital on one screen',
      desc: 'From the moment a patient reaches reception until discharge, every department stays connected in real time — and the cashier and accounts reconcile themselves.',
      features: ['Reception, booking and cashier connected in real time', 'Electronic medical records with lab, radiology and pharmacy', 'Emergency, surgery and inpatient care with full follow-up', 'HR, payroll and complete accounting', 'Android app for doctors and nurses'],
      platforms: ['Web', 'Android'],
      screen: { title: 'Reception', rows: ['New booking — Internal medicine', 'Lab result ready', 'Referred to radiology', 'Payment received'] },
    },
    ar: {
      name: 'Trova Hospital', kicker: 'للمستشفيات والمراكز الطبية', tagline: 'مستشفاك كله في شاشة واحدة',
      desc: 'من لحظة دخول المريض للاستقبال لحد خروجه: كل قسم متصل بالتاني لحظياً، والخزنة والحسابات بتتقفل لوحدها.',
      features: ['استقبال وحجز وخزنة متصلين لحظة بلحظة', 'ملف طبي إلكتروني مع المعمل والأشعة والصيدلية', 'طوارئ وعمليات وإقامة داخلية بمتابعة كاملة', 'موارد بشرية ومرتبات ومحاسبة متكاملة', 'تطبيق أندرويد للأطباء والتمريض'],
      platforms: ['ويب', 'أندرويد'],
      screen: { title: 'الاستقبال', rows: ['حجز جديد — عيادة الباطنة', 'نتيجة معمل جاهزة', 'تحويل للأشعة', 'سداد في الخزنة'] },
    },
  },
  {
    id: 'nabd', photo: 'assets/video/training.webp', video: 'assets/video/training.mp4', alt: { en: 'Trainees working on laptops in a training session', ar: 'متدربين شغالين على اللابتوب في جلسة تدريب' }, device: 'laptop',
    color: { primary: '#F5B69E', secondary: '#8DB9F0', ink: '#B4583A' },
    en: {
      name: 'Trova Training Center', kicker: 'For training centers', tagline: 'Feel the pulse of your training center in seconds',
      desc: 'A financial and operational command center: net position, money in and out, and everything that needs your attention today.',
      features: ['Financial cockpit: net position and cash flow, live', 'Clients, courses, packages and companies in one workspace', 'Treasury, invoices, purchases and always-balanced journals', 'Period-over-period reports with one-click export', 'Biometric login and two-factor authentication'],
      platforms: ['Web', 'Desktop'],
      screen: { title: 'Command center', rows: ['Net position ↑', "Today's collections", 'Courses starting this week', 'Alert: invoice due'] },
    },
    ar: {
      name: 'Trova Training Center', kicker: 'لمراكز التدريب', tagline: 'اعرف نبض مركزك التدريبي في ثوانٍ',
      desc: 'مركز قيادة مالي وتشغيلي: صافي المركز، التدفقات الداخلة والخارجة، وكل اللي محتاج انتباهك النهارده.',
      features: ['مركز قيادة مالي: صافي المركز والتدفقات لحظياً', 'عملاء ودورات وحقائب وشركات في مساحة واحدة', 'خزنة وفواتير ومشتريات وقيود يومية متوازنة', 'تقارير ومقارنات بين الفترات وتصدير بنقرة', 'دخول بالبصمة وتحقق ثنائي لحماية بياناتك'],
      platforms: ['ويب', 'سطح المكتب'],
      screen: { title: 'مركز القيادة', rows: ['صافي المركز ↑', 'تحصيلات اليوم', 'دورات تبدأ هذا الأسبوع', 'تنبيه: فاتورة مستحقة'] },
    },
  },
  {
    id: 'erp', photo: 'assets/people/erp.webp', alt: { en: 'A team reviewing numbers together on laptops', ar: 'فريق بيراجع الأرقام سوا على اللابتوب' }, device: 'phone',
    color: { primary: '#7F8CE8', secondary: '#F5B69E', ink: '#3B3A98' },
    en: {
      name: 'Trova ERP', kicker: 'For multi-branch companies', tagline: 'Your whole company, every branch, one system',
      desc: 'Accounting, inventory, treasury and HR with precise permissions for every role and branch — on web, mobile and desktop.',
      features: ['Accounting with always-balanced entries and a precise ledger engine', 'Inventory, item valuation and inter-branch transfers', 'Treasury, HR and role-based permissions', 'Field app that works offline and syncs automatically', 'The same data on web, mobile and desktop'],
      platforms: ['Web', 'Mobile', 'Desktop'],
      screen: { title: 'Inventory', rows: ['Transfer Cairo → Alexandria', 'Journal entry balanced ✓', 'Purchase order approved', 'Field sync complete'] },
    },
    ar: {
      name: 'Trova ERP', kicker: 'للشركات متعددة الفروع', tagline: 'كل مؤسستك بكل فروعها في نظام واحد',
      desc: 'محاسبة ومخزون وخزينة وموارد بشرية بصلاحيات دقيقة لكل دور وفرع، على الويب والموبايل وسطح المكتب.',
      features: ['محاسبة بقيود متوازنة دائماً ومحرك حسابات دقيق', 'مخزون وتقييم أصناف وتحويلات بين الفروع', 'خزينة وموارد بشرية وصلاحيات لكل دور', 'تطبيق ميداني يشتغل بدون إنترنت ويتزامن تلقائياً', 'نفس البيانات على الويب والموبايل وسطح المكتب'],
      platforms: ['ويب', 'موبايل', 'سطح المكتب'],
      screen: { title: 'المخزون', rows: ['تحويل القاهرة ← الإسكندرية', 'قيد يومية متوازن ✓', 'أمر شراء معتمد', 'مزامنة ميدانية'] },
    },
  },
  {
    id: 'iptv', photo: 'assets/people/iptv.webp', alt: { en: 'A family relaxing together on the sofa', ar: 'عائلة قاعدة سوا على الكنبة' }, device: 'tv',
    color: { primary: '#B7A6EE', secondary: '#F5B69E', ink: '#6B47B0' },
    en: {
      name: 'Trova IPTV', kicker: 'For watching & entertainment', tagline: 'Your channels, movies and series on every screen',
      desc: 'A fast streaming app for mobile and Android TV: live TV, program guide, recordings and multi-view.',
      features: ['Live TV, movies and series in a clean, simple interface', 'Program guide, recordings and resume where you left off', 'Multi-view: watch several channels at once', 'Favorites, quick search and PIN parental lock', 'Automatic updates and encrypted login data'],
      platforms: ['Android', 'Android TV'],
      screen: { title: 'Home', rows: ['Live', 'Movies', 'Series', 'Guide'] },
    },
    ar: {
      name: 'Trova IPTV', kicker: 'للمشاهدة والترفيه', tagline: 'قنواتك وأفلامك ومسلسلاتك على كل شاشة',
      desc: 'تطبيق مشاهدة سريع للموبايل وأندرويد TV: بث مباشر ودليل برامج وتسجيلات ومشاهدة متعددة.',
      features: ['بث مباشر وأفلام ومسلسلات في واجهة سهلة', 'دليل برامج وتسجيلات واستكمال من حيث توقفت', 'مشاهدة متعددة: أكثر من قناة في نفس الوقت', 'مفضلة وبحث سريع وقفل أبوي برقم سري', 'تحديثات تلقائية وبيانات دخول مشفّرة'],
      platforms: ['أندرويد', 'Android TV'],
      screen: { title: 'الرئيسية', rows: ['مباشر', 'أفلام', 'مسلسلات', 'الدليل'] },
    },
  },
];

export const STATS = [
  { value: 4, suffix: '', en: 'Integrated products', ar: 'منتجات متكاملة' },
  { value: 15, suffix: '+', en: 'Modules in Trova Hospital', ar: 'وحدة في Trova Hospital' },
  { value: 4, suffix: '', en: 'Platforms: web, mobile, desktop & TV', ar: 'منصات: ويب وموبايل وسطح مكتب وتلفزيون' },
  { value: 100, suffix: '%', en: 'Arabic-ready, right-to-left interfaces', ar: 'واجهات جاهزة للعربي من اليمين لليسار' },
];

export const WHY = [
  { en: ['Built for the region', 'Native Arabic right-to-left interfaces, designed for how teams here actually work.'], ar: ['متصمم للمنطقة', 'واجهات عربية أصلية من اليمين لليسار، على مقاس طريقة الشغل هنا.'] },
  { en: ['Bank-grade security', 'Two-factor login, encryption of sensitive data, and precise permissions for every user.'], ar: ['أمان على مستوى البنوك', 'تحقق ثنائي، تشفير البيانات الحساسة، وصلاحيات دقيقة لكل مستخدم.'] },
  { en: ['Works everywhere', 'Web, mobile, desktop and TV — one set of data, always in sync.'], ar: ['يشتغل في كل مكان', 'ويب وموبايل وسطح مكتب وتلفزيون، ببيانات واحدة متزامنة.'] },
  { en: ['Accounts you can trust', 'Always-balanced entries and audit-ready reports at any moment.'], ar: ['حسابات مضبوطة', 'قيود متوازنة دائماً وتقارير جاهزة للمراجعة في أي لحظة.'] },
];

export const MARQUEE = {
  en: ['Electronic medical records', 'Lab & radiology', 'Pharmacy', 'Payroll', 'Double-entry accounting', 'Inventory valuation', 'Multi-branch', 'Offline field app', 'Biometric login', 'Two-factor auth', 'Live TV', 'Program guide', 'Multi-view', 'Reports & export', 'Role-based access', 'Desktop app'],
  ar: ['ملف طبي إلكتروني', 'معمل وأشعة', 'صيدلية', 'مرتبات', 'محاسبة قيد مزدوج', 'تقييم مخزون', 'فروع متعددة', 'تطبيق ميداني بدون إنترنت', 'دخول بالبصمة', 'تحقق ثنائي', 'بث مباشر', 'دليل برامج', 'مشاهدة متعددة', 'تقارير وتصدير', 'صلاحيات حسب الدور', 'تطبيق سطح مكتب'],
};

export const STEPS = [
  { en: ['Discover', 'We study your workflow, branches and reports in a short discovery session.'], ar: ['نفهم شغلك', 'نقعد معاك جلسة قصيرة نفهم فيها طريقة الشغل والفروع والتقارير.'] },
  { en: ['Configure', 'Your system is set up with your data, users, permissions and branding.'], ar: ['نجهّز النظام', 'نظبط النظام ببياناتك ومستخدمينك وصلاحياتهم وهويتك.'] },
  { en: ['Train', 'Hands-on training for every role, from reception to finance.'], ar: ['ندرّب فريقك', 'تدريب عملي لكل دور، من الاستقبال لحد الحسابات.'] },
  { en: ['Grow', 'Continuous updates and direct support as your organization grows.'], ar: ['نكبر معاك', 'تحديثات مستمرة ودعم مباشر مع كل خطوة نمو.'] },
];

export const FAQ = [
  { en: ['Do the systems work in Arabic and English?', 'Yes. Interfaces are designed right-to-left for Arabic from the start, and this website itself switches between English and Arabic.'], ar: ['الأنظمة شغالة عربي وإنجليزي؟', 'أيوه. الواجهات متصممة للعربي من اليمين لليسار من الأساس، والموقع ده نفسه بيتحول بين الإنجليزي والعربي.'] },
  { en: ['Can I run it on my own server?', 'Yes. The systems can run on your own server or on a cloud server, with documented backups and restore.'], ar: ['ينفع أشغّله على سيرفر عندي؟', 'أيوه. الأنظمة بتشتغل على سيرفرك أو على سيرفر سحابي، مع نسخ احتياطي واسترجاع موثقين.'] },
  { en: ['What about multiple branches?', 'Trova ERP and Trova Hospital separate data by branch with permissions for each user, while management sees the full picture.'], ar: ['لو عندي أكتر من فرع؟', 'Trova ERP وTrova Hospital بيفصلوا البيانات حسب الفرع بصلاحيات لكل مستخدم، والإدارة شايفة الصورة كاملة.'] },
  { en: ['Is my data secure?', 'Sensitive data is encrypted, logins support two-factor authentication, and every action is tied to a user and a role.'], ar: ['بياناتي في أمان؟', 'البيانات الحساسة مشفّرة، والدخول بتحقق ثنائي، وكل عملية مربوطة بمستخدم ودور.'] },
  { en: ['How do I get a demo?', 'Send us a message on WhatsApp or use the form below, and we will book a live demo at a time that suits you.'], ar: ['إزاي آخد عرض تجريبي؟', 'ابعتلنا على واتساب أو استخدم النموذج تحت، ونحجز معاك عرض حي في الوقت اللي يناسبك.'] },
];
