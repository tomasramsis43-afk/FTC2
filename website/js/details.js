// Full product overviews, English and Arabic. Every module listed here exists in the product's code.
// Shape: DETAILS[id][lang] = { intro, groups: [{ t, items: [] }], runs: [] }
export const DETAILS = {
  hospital: {
    en: {
      intro: 'Trova Hospital follows every patient from the first booking to discharge. Each department works on its own screen, everything updates live across the building, and money, stock and staff are tracked in the same system — so management always sees the real picture.',
      groups: [
        { t: 'Patients & front desk', items: ['Reception and patient registration', 'Online booking', 'Queue display and waiting-room receipts', 'Complete patient file (EMR)', 'Complaints follow-up'] },
        { t: 'Clinical care', items: ['Clinics and doctor schedules', 'Emergency department', 'Operating rooms', 'Inpatient wards', 'Laboratory with result verification', 'Radiology', 'Pharmacy', 'Blood bank'] },
        { t: 'Finance', items: ['Cashier and treasury', 'Doctor statements', 'Contracts and service pricing', 'Full accounting', 'Fixed assets', 'Suppliers and purchasing'] },
        { t: 'Operations & management', items: ['HR and payroll', 'Inventory', 'Equipment and maintenance', 'Fleet and hotel services', 'Quality and compliance', 'Approvals and audit trail', 'Daily KPIs and reports'] },
      ],
      runs: ['Web screens for every department', 'Android app for doctors and nurses', 'Live updates across departments', 'Data separated by branch, with a role for every user'],
    },
    ar: {
      intro: 'Trova Hospital بيتابع كل مريض من أول حجز لحد الخروج. كل قسم شغال على شاشته، وكل حاجة بتتحدث لحظياً في المستشفى كله، والفلوس والمخزون والموظفين متسجلين في نفس النظام، فالإدارة شايفة الصورة الحقيقية على طول.',
      groups: [
        { t: 'المرضى والاستقبال', items: ['الاستقبال وتسجيل المرضى', 'الحجز أونلاين', 'شاشة الدور وإيصالات الانتظار', 'ملف المريض الكامل (EMR)', 'متابعة الشكاوى'] },
        { t: 'الرعاية الطبية', items: ['العيادات ومواعيد الأطباء', 'الطوارئ', 'العمليات', 'الأقسام الداخلية', 'المعمل مع اعتماد النتائج', 'الأشعة', 'الصيدلية', 'بنك الدم'] },
        { t: 'الماليات', items: ['الكاشير والخزينة', 'كشوف حساب الأطباء', 'العقود وتسعير الخدمات', 'محاسبة كاملة', 'الأصول الثابتة', 'الموردين والمشتريات'] },
        { t: 'التشغيل والإدارة', items: ['الموارد البشرية والمرتبات', 'المخازن', 'الأجهزة والصيانة', 'الأسطول والخدمات الفندقية', 'الجودة والالتزام', 'الموافقات وسجل المراجعة', 'مؤشرات وتقارير يومية'] },
      ],
      runs: ['شاشات ويب لكل قسم', 'تطبيق أندرويد للأطباء والتمريض', 'تحديث لحظي بين الأقسام', 'بيانات منفصلة لكل فرع، ودور لكل مستخدم'],
    },
  },
  nabd: {
    en: {
      intro: 'Trova Training Center runs the whole business of a training center: trainees and corporate clients, courses and packages, invoices and payments, and the accounts behind them. A live financial cockpit shows where the money is, and every report can be printed or exported in one click.',
      groups: [
        { t: 'Trainees & clients', items: ['Client workspace with full history', 'Search by ID', 'Follow-ups and alerts', 'Bulk operations'] },
        { t: 'Courses & companies', items: ['Courses and packages', 'Corporate clients', 'Certificate and course validity tracking'] },
        { t: 'Money', items: ['Invoices and receipts', 'Purchases', 'Treasury', 'Double-entry accounting', 'Financial cockpit: net position and cash flow, live'] },
        { t: 'Reports & control', items: ['Report studio with print and export', 'Daily activity digest', 'Notification center', 'Permissions for every user'] },
      ],
      runs: ['Web app that keeps working offline', 'Windows desktop app', 'Biometric, QR-code and two-factor login', 'Automatic backups, including to Google Drive'],
    },
    ar: {
      intro: 'Trova Training Center بيدير شغل مركز التدريب كله: المتدربين والشركات، الكورسات والباقات، الفواتير والتحصيل، والحسابات اللي وراهم. لوحة مالية لحظية بتوريك فلوسك فين، وأي تقرير تطبعه أو تصدّره بضغطة واحدة.',
      groups: [
        { t: 'المتدربين والعملاء', items: ['ملف عميل بكل تاريخه', 'بحث بالرقم القومي', 'متابعات وتنبيهات', 'عمليات جماعية'] },
        { t: 'الكورسات والشركات', items: ['الكورسات والباقات', 'عملاء الشركات', 'متابعة صلاحية الشهادات والكورسات'] },
        { t: 'الفلوس', items: ['الفواتير والإيصالات', 'المشتريات', 'الخزينة', 'محاسبة قيد مزدوج', 'لوحة مالية: صافي المركز والتدفق النقدي لحظياً'] },
        { t: 'التقارير والتحكم', items: ['استوديو تقارير مع طباعة وتصدير', 'ملخص نشاط يومي', 'مركز إشعارات', 'صلاحيات لكل مستخدم'] },
      ],
      runs: ['تطبيق ويب بيشتغل حتى من غير إنترنت', 'برنامج ويندوز', 'دخول بالبصمة أو QR أو تحقق ثنائي', 'نسخ احتياطي تلقائي، ومنه على Google Drive'],
    },
  },
  erp: {
    en: {
      intro: 'Trova ERP is one system for a trading or distribution company with several branches: sales, purchasing, stock, treasury, accounting, HR and field technicians, all on the same data. Accounting entries are always balanced, and every user only sees their own branch and role.',
      groups: [
        { t: 'Sales & customers', items: ['Sales and invoicing', 'Customer accounts', 'Contracts and installments'] },
        { t: 'Purchasing & stock', items: ['Purchasing', 'Inventory and item valuation', 'Transfers between branches'] },
        { t: 'Money', items: ['Treasury and banks', 'Double-entry accounting with always-balanced journals', 'Period reports with one-click export'] },
        { t: 'People & field', items: ['Human resources', 'Field technicians app', 'Role-based permissions per branch'] },
      ],
      runs: ['Web console you can install like an app', 'Android field app that syncs when back online', 'Windows desktop program', 'Arabic and English interfaces'],
    },
    ar: {
      intro: 'Trova ERP نظام واحد لشركة تجارة أو توزيع بفروع: مبيعات ومشتريات ومخزون وخزينة ومحاسبة وموارد بشرية وفنيين في الميدان، كله على نفس البيانات. القيود المحاسبية متوازنة دايماً، وكل مستخدم شايف فرعه ودوره بس.',
      groups: [
        { t: 'المبيعات والعملاء', items: ['المبيعات والفواتير', 'حسابات العملاء', 'العقود والأقساط'] },
        { t: 'المشتريات والمخزون', items: ['المشتريات', 'المخزون وتقييم الأصناف', 'التحويل بين الفروع'] },
        { t: 'الفلوس', items: ['الخزينة والبنوك', 'محاسبة قيد مزدوج بقيود متوازنة دايماً', 'تقارير الفترات مع تصدير بضغطة'] },
        { t: 'الأفراد والميدان', items: ['الموارد البشرية', 'تطبيق الفنيين في الميدان', 'صلاحيات حسب الدور لكل فرع'] },
      ],
      runs: ['لوحة ويب تتثبت كأنها تطبيق', 'تطبيق أندرويد ميداني بيتزامن لما النت يرجع', 'برنامج ويندوز', 'واجهات عربي وإنجليزي'],
    },
  },
  iptv: {
    en: {
      intro: 'Trova IPTV is a fast player for phones and Android TV. Add your own Xtream Codes or M3U playlist and get live channels with a full program guide, movies and series, recordings and multi-view — with a separate profile for everyone at home.',
      groups: [
        { t: 'Watch', items: ['Live TV with a full program guide (EPG)', 'Movies and series', 'Catch-up TV', 'Continue watching', 'Multi-view: several channels at once', 'Recordings'] },
        { t: 'Your playlists', items: ['Xtream Codes accounts', 'M3U playlists', 'Rich artwork and details for titles'] },
        { t: 'For everyone at home', items: ['Profiles', 'Favorites and fast search', 'Subtitles', 'Parental PIN lock', 'Trakt sync'] },
        { t: 'Devices & safety', items: ['Android phones', 'Android TV with remote (D-pad) navigation', 'Pair the TV from your phone', 'Backup and restore settings', 'Encrypted login details and automatic updates'] },
      ],
      runs: ['Android', 'Android TV', 'Works with the playlists you already have', 'No content included: you bring your own subscription'],
    },
    ar: {
      intro: 'Trova IPTV مشغّل سريع للموبايل وAndroid TV. ضيف حساب Xtream Codes أو قائمة M3U بتاعتك، وتاخد قنوات مباشرة بدليل برامج كامل، وأفلام ومسلسلات، وتسجيلات ومشاهدة متعددة، مع بروفايل منفصل لكل واحد في البيت.',
      groups: [
        { t: 'المشاهدة', items: ['بث مباشر بدليل برامج كامل (EPG)', 'أفلام ومسلسلات', 'مشاهدة اللي فاتك (Catch-up)', 'استكمال المشاهدة', 'مشاهدة متعددة: كذا قناة في نفس الوقت', 'التسجيلات'] },
        { t: 'القوائم بتاعتك', items: ['حسابات Xtream Codes', 'قوائم M3U', 'صور وتفاصيل غنية لكل عمل'] },
        { t: 'لكل اللي في البيت', items: ['بروفايلات', 'المفضلة وبحث سريع', 'الترجمة', 'قفل أبوي برقم سري', 'مزامنة Trakt'] },
        { t: 'الأجهزة والأمان', items: ['موبايلات أندرويد', 'Android TV بالتنقل بالريموت', 'اربط التلفزيون من موبايلك', 'نسخ واسترجاع الإعدادات', 'بيانات دخول مشفّرة وتحديثات تلقائية'] },
      ],
      runs: ['أندرويد', 'Android TV', 'بيشتغل بالقوائم اللي عندك', 'مفيش محتوى مدمج: الاشتراك بتاعك إنت'],
    },
  },
};
