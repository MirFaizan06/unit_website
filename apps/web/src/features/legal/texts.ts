import type { Locale } from '@/i18n/locales';
import type { LegalPageName } from './LegalLinks';

type LegalText = { intro: string; sections: { title: string; points: string[] }[] };

/** Kept apart from the other texts, so nobody downloads them before opening one of the pages.
 * The privacy notice describes what the app really does: the times match
 * service_begin_cleanup in the database, and the ads match features/files/adGate.ts.
 * Change both together, and the date in config/legal.ts. */
export const legalTexts: Record<Locale, Record<LegalPageName, LegalText>> = {
  en: {
    privacy: {
      intro:
        'This site helps students in Jammu and Kashmir find study material. We ask for as little as we can, and we do not sell your information. This page says what we keep, why, for how long, and what you can do about it.',
      sections: [
        {
          title: 'What we keep about you',
          points: [
            'Your name, email address and password. The password is stored only in scrambled form, so nobody here can read it.',
            'Students: university, college, course, semester and subjects. Universities and colleges: the institution, its website, the name and position of the person who registered it, and what they write to help us check it.',
            'What you do here: uploads, downloads, saved material, likes, follows, blocks, requests, reports, applications to upload, material you send to someone, and the days you were active, which count towards badges.',
            'A bio, if you write one.',
            'We do not ask for your date of birth, phone number or home address, and we do not keep what you search for.',
          ],
        },
        {
          title: 'What it is used for',
          points: [
            'To run your account, show material that fits your studies and provide the features you use.',
            'To check uploads, limit misuse, answer reports and keep the site secure.',
            'To send the emails your account needs, such as confirming your address or a new password. We send no advertising by email.',
            'We use your information because you agreed when you made your account. You can take that back at any time by deleting the account.',
          ],
        },
        {
          title: 'Who can see it',
          points: [
            'Your profile is private until you make it public. A public profile shows your name, bio, university, badges and published material to signed-in members. Your email, semester and subjects are never shown there.',
            'If something you upload is published, your name is shown with it and on the contributors page, also to visitors who are not signed in. The contributors page also says whether you are a student or an institution, and counts your published material and its downloads.',
            'When you send material to someone, or follow someone, they can see your name.',
            'Admins can see your profile and studies, and part of your email address. Their changes are logged.',
            'When we have verified a university or college, its name is shown to everyone as a member, and its profile is open to signed-in members until it chooses otherwise. Only admins see who registered it and the full email address, and they may write to that address to check the registration.',
            'We hand information to an authority only when the law requires it.',
          ],
        },
        {
          title: 'Companies that work for us',
          points: [
            'Supabase keeps the accounts and lists, Cloudflare keeps and delivers the files, and Vercel delivers the pages. An email company sends the account emails.',
            'Like every web service, they also process technical details such as your internet address and browser. They may do so outside India.',
          ],
        },
        {
          title: 'Ads',
          points: [
            'A short ad may be offered before a download, to help pay for the site. Nothing is loaded from an ad company until you choose to watch it.',
            'Ads come from Google. When one is shown, Google receives your internet address and details of your browser, and may use cookies to count ads and stop fraud. Google explains this at policies.google.com/technologies/ads.',
            'We ask Google for ads that are not based on your interests. We do not give Google your name, email address or studies.',
          ],
        },
        {
          title: 'How long it is kept',
          points: [
            'Your account and what belongs to it: until you delete the account.',
            'We clean up regularly. Uploads we refused go after 90 days, material we removed and notifications after 180 days, the record of your downloads after a year, and the log of admin changes after two years.',
            'Backup copies can hold deleted information until they are replaced.',
          ],
        },
        {
          title: 'Your rights',
          points: [
            'On the Profile page you can read and correct your details, hide your profile and delete your account.',
            'Material of yours that is already published stays after you delete your account, without your name. Write to us if you want it taken down as well.',
            'You can write to us to ask what we hold about you, to have it corrected or erased, or to name someone who may use these rights for you if you die or cannot act yourself.',
            'If our answer does not settle your complaint, you can go to the Data Protection Board of India.',
          ],
        },
        {
          title: 'If you are under 18',
          points: [
            'Use this site only with the agreement of a parent or guardian. They can write to us to see, correct or delete your information.',
            'We do not follow what young people do on other sites, and we do not choose ads by their interests.',
          ],
        },
        {
          title: 'Stored on your device',
          points: [
            'Your sign-in and your choice of language. We set no tracking cookies. Google may set cookies when you watch an ad.',
          ],
        },
        {
          title: 'Safety and changes',
          points: [
            'Connections are encrypted, files are private and opened through links that expire, and only admins with a second sign-in step can manage the site. No system is perfectly safe. If a leak affects you, we will tell you and the Data Protection Board.',
            'If this page changes in an important way, we announce it on the site before it takes effect.',
          ],
        },
      ],
    },
    terms: {
      intro:
        'By using this site you agree to these terms. It is an independent project, not a service of any university, college or board.',
      sections: [
        {
          title: 'The material',
          points: [
            'Material is checked by a person before it is published, but it can still contain mistakes. Compare it with what your college gives you.',
            'Model papers and mock tests are practice made by our team. They are not official and do not predict an exam.',
            'Rights stay with whoever made the material. Use it for your own study and do not sell it.',
          ],
        },
        {
          title: 'Your account',
          points: [
            'Give correct details and keep your password to yourself. You are responsible for what is done with your account.',
            'Use one account, and do not pretend to be someone else.',
            'If you are under 18, a parent or guardian must agree to these terms for you.',
            'Badges show activity on this site. They are not certificates.',
          ],
        },
        {
          title: 'What you upload',
          points: [
            'You keep your rights. You allow us, without payment, to store the file, check it, publish it here with your name and let others download it for their studies.',
            'You confirm that you made it or may share it, and that it follows the upload guidelines. If someone else has a rightful claim because of your upload, you answer for it.',
            'You can ask us to take your material down at any time. Copies that people already downloaded cannot be called back.',
          ],
        },
        {
          title: 'What is not allowed',
          points: [
            'Uploading material you have no right to share, or anything against the upload guidelines.',
            'Anything unlawful, obscene, hateful, misleading or harmful to children, or that contains a virus.',
            'Harassing people, or using reports, requests or sharing to bother them.',
            'Copying the site in bulk, getting around its limits, clicking ads to earn money for anyone, or trying to break into it.',
          ],
        },
        {
          title: 'Complaints and takedowns',
          points: [
            'Use “Report a problem” on the page of the material, or write to the address below. If your rights are affected, give the address of the page and say what is yours and how you know.',
            'We confirm a written complaint within 24 hours and settle it within 7 days. Complaints about private or intimate pictures come first.',
            'If you disagree with our decision, you can appeal to the Grievance Appellate Committee of the Government of India within 30 days.',
          ],
        },
        {
          title: 'What we may do',
          points: [
            'We may refuse or take down material, and suspend an account that breaks these terms. You are told the reason and can write to us about it.',
            'There are limits on how much one person can upload, download and send in a short time, so that the site keeps working for everyone.',
            'The site is free and may show ads. It may be changed, unavailable or closed. Keep your own copy of anything important.',
          ],
        },
        {
          title: 'Responsibility and law',
          points: [
            'We run the site with care, but offer it as it is. As far as the law allows, we are not responsible for exam results or for losses from mistakes in the material or from the site being unavailable.',
            'Links to other sites lead to services we do not control.',
            'The laws of India apply.',
            'If these terms change in an important way, we announce it on the site. Using the site after that means you accept the new terms.',
          ],
        },
      ],
    },
    guidelines: {
      intro:
        'Good uploads save other students time. Every upload is checked by a person before it is published.',
      sections: [
        {
          title: 'Welcome',
          points: [
            'Notes you wrote yourself, or that the author agreed you may share.',
            'Clear, complete and readable PDF files, turned the right way up.',
            'The right university, subject and semester, and a title that says what is inside.',
          ],
        },
        {
          title: 'Not accepted',
          points: [
            'Scanned or copied textbooks, and paid course material.',
            'Question papers from an exam that has not finished yet, or that were not released to students.',
            'Anything with personal information: roll numbers, marks, phone numbers, signatures or photos of people.',
            'Advertising, contact details for tuition, or links to other groups.',
            'Text copied from someone else and presented as your own.',
          ],
        },
        {
          title: 'Before you upload',
          points: [
            'Open the file once and look at every page.',
            'Cover or remove names, roll numbers and signatures.',
            'Say in the details where the material comes from. This makes the check faster.',
          ],
        },
        {
          title: 'After you upload',
          points: [
            'An admin opens the file and either publishes it or refuses it with a reason. You get a notification, and you can correct it and upload again.',
            'Published material carries your name, and you appear on the contributors page.',
            'Someone who keeps breaking these rules can lose the right to upload.',
          ],
        },
        {
          title: 'If something is wrong',
          points: [
            'Use “Report a problem” on the page of the material. Reports about personal information and permission are looked at first.',
            'If you own the rights to something published here, write to us with its address and we will look into it.',
          ],
        },
      ],
    },
  },
  ur: {
    privacy: {
      intro:
        'یہ سائٹ جموں و کشمیر کے طلبہ کو پڑھائی کا مواد تلاش کرنے میں مدد دیتی ہے۔ ہم کم سے کم معلومات مانگتے ہیں اور آپ کی معلومات فروخت نہیں کرتے۔ اس صفحے پر لکھا ہے کہ ہم کیا رکھتے ہیں، کیوں، کب تک، اور آپ کیا کر سکتے ہیں۔',
      sections: [
        {
          title: 'ہم آپ کے بارے میں کیا رکھتے ہیں',
          points: [
            'آپ کا نام، ای میل اور پاس ورڈ۔ پاس ورڈ ایسی شکل میں محفوظ ہوتا ہے کہ یہاں کوئی اسے پڑھ نہیں سکتا۔',
            'طلبہ: یونیورسٹی، کالج، کورس، سمسٹر اور مضامین۔ یونیورسٹیاں اور کالج: ادارہ، اس کی ویب سائٹ، رجسٹر کرنے والے کا نام اور عہدہ، اور جانچ میں مدد کے لیے لکھی گئی بات۔',
            'یہاں آپ کی سرگرمی: اپ لوڈ، ڈاؤن لوڈ، محفوظ مواد، پسند، فالو، بلاک، درخواستیں، شکایات، اپ لوڈ کی اجازت کی درخواست، کسی کو بھیجا گیا مواد، اور وہ دن جب آپ نے سائٹ استعمال کی، جو بیج کے لیے گنے جاتے ہیں۔',
            'آپ کا تعارف، اگر آپ لکھیں۔',
            'ہم تاریخِ پیدائش، فون نمبر یا گھر کا پتہ نہیں مانگتے، اور یہ محفوظ نہیں کرتے کہ آپ نے کیا تلاش کیا۔',
          ],
        },
        {
          title: 'اس کا استعمال',
          points: [
            'آپ کا اکاؤنٹ چلانے، آپ کی پڑھائی کے مطابق مواد دکھانے اور آپ کے زیرِ استعمال سہولتیں فراہم کرنے کے لیے۔',
            'اپ لوڈ کی جانچ، غلط استعمال کی روک تھام، شکایات کے جواب اور سائٹ کی حفاظت کے لیے۔',
            'اکاؤنٹ کے لیے ضروری ای میل بھیجنے کے لیے، جیسے پتے کی تصدیق یا نیا پاس ورڈ۔ ہم ای میل سے اشتہار نہیں بھیجتے۔',
            'ہم آپ کی معلومات اس لیے استعمال کرتے ہیں کہ آپ نے اکاؤنٹ بناتے وقت اجازت دی۔ اکاؤنٹ حذف کر کے آپ یہ اجازت کسی بھی وقت واپس لے سکتے ہیں۔',
          ],
        },
        {
          title: 'اسے کون دیکھ سکتا ہے',
          points: [
            'آپ کا پروفائل نجی رہتا ہے جب تک آپ خود اسے عام نہ کریں۔ عام پروفائل میں سائن اِن ارکان کو آپ کا نام، تعارف، یونیورسٹی، بیج اور شائع شدہ مواد نظر آتا ہے۔ ای میل، سمسٹر اور مضامین وہاں کبھی نہیں دکھائے جاتے۔',
            'اگر آپ کا اپ لوڈ شائع ہو جائے تو اس کے ساتھ اور معاونین کے صفحے پر آپ کا نام سب کو نظر آتا ہے، ان کو بھی جو سائن اِن نہیں۔ معاونین کے صفحے پر یہ بھی لکھا ہوتا ہے کہ آپ طالب علم ہیں یا ادارہ، اور آپ کے شائع شدہ مواد اور اس کے ڈاؤن لوڈ کی تعداد۔',
            'جب آپ کسی کو مواد بھیجتے یا فالو کرتے ہیں تو اسے آپ کا نام نظر آ سکتا ہے۔',
            'ایڈمن آپ کا پروفائل، تعلیمی معلومات اور ای میل کا کچھ حصہ دیکھ سکتے ہیں۔ ان کی تبدیلیوں کا ریکارڈ رکھا جاتا ہے۔',
            'کسی یونیورسٹی یا کالج کی تصدیق کے بعد اس کا نام رکن کے طور پر سب کو نظر آتا ہے، اور اس کا پروفائل سائن اِن ارکان دیکھ سکتے ہیں جب تک ادارہ اسے بند نہ کرے۔ اسے رجسٹر کرنے والے کا نام اور پورا ای میل پتہ صرف ایڈمن دیکھتے ہیں، اور جانچ کے لیے اس پتے پر لکھ سکتے ہیں۔',
            'ہم کسی سرکاری ادارے کو معلومات صرف تب دیتے ہیں جب قانون اس کا تقاضا کرے۔',
          ],
        },
        {
          title: 'ہمارے لیے کام کرنے والی کمپنیاں',
          points: [
            'اکاؤنٹ اور فہرستیں Supabase میں محفوظ ہوتی ہیں، فائلیں Cloudflare میں، اور صفحات Vercel پہنچاتا ہے۔ اکاؤنٹ کے ای میل ایک ای میل کمپنی بھیجتی ہے۔',
            'ہر ویب سروس کی طرح یہ بھی انٹرنیٹ ایڈریس اور براؤزر جیسی تکنیکی معلومات استعمال کرتی ہیں، اور یہ کام بھارت سے باہر بھی ہو سکتا ہے۔',
          ],
        },
        {
          title: 'اشتہارات',
          points: [
            'سائٹ کا خرچ پورا کرنے کے لیے ڈاؤن لوڈ سے پہلے ایک مختصر اشتہار پیش کیا جا سکتا ہے۔ جب تک آپ خود اسے دیکھنا نہ چنیں، اشتہار کی کمپنی سے کچھ بھی نہیں آتا۔',
            'اشتہار Google کے ہوتے ہیں۔ اشتہار دکھاتے وقت Google کو آپ کا انٹرنیٹ ایڈریس اور براؤزر کی معلومات ملتی ہیں، اور وہ اشتہار گننے اور دھوکا روکنے کے لیے کوکیز استعمال کر سکتا ہے۔ اس کی تفصیل policies.google.com/technologies/ads پر ہے۔',
            'ہم Google سے ایسے اشتہار مانگتے ہیں جو آپ کی دلچسپیوں پر مبنی نہ ہوں۔ ہم اسے آپ کا نام، ای میل یا تعلیمی معلومات نہیں دیتے۔',
          ],
        },
        {
          title: 'یہ کب تک رکھا جاتا ہے',
          points: [
            'آپ کا اکاؤنٹ اور اس سے جڑی معلومات: جب تک آپ اکاؤنٹ حذف نہ کریں۔',
            'ہم باقاعدگی سے صفائی کرتے ہیں۔ نامنظور اپ لوڈ 90 دن بعد، ہٹایا گیا مواد اور اطلاعات 180 دن بعد، آپ کے ڈاؤن لوڈ کا ریکارڈ ایک سال بعد، اور ایڈمن کی تبدیلیوں کا ریکارڈ دو سال بعد۔',
            'بیک اپ میں حذف شدہ معلومات اس وقت تک رہ سکتی ہیں جب تک نیا بیک اپ اس کی جگہ نہ لے۔',
          ],
        },
        {
          title: 'آپ کے حقوق',
          points: [
            'پروفائل کے صفحے پر آپ اپنی معلومات دیکھ اور درست کر سکتے ہیں، پروفائل چھپا سکتے ہیں اور اکاؤنٹ حذف کر سکتے ہیں۔',
            'اکاؤنٹ حذف کرنے کے بعد بھی آپ کا شائع شدہ مواد آپ کے نام کے بغیر رہتا ہے۔ اسے بھی ہٹوانا ہو تو ہمیں لکھیں۔',
            'آپ ہمیں لکھ کر پوچھ سکتے ہیں کہ ہمارے پاس آپ کی کیا معلومات ہیں، انہیں درست یا حذف کروا سکتے ہیں، یا کسی ایسے شخص کا نام دے سکتے ہیں جو آپ کی وفات یا معذوری کی صورت میں یہ حقوق استعمال کرے۔',
            'اگر ہمارے جواب سے آپ کی شکایت دور نہ ہو تو آپ ڈیٹا پروٹیکشن بورڈ آف انڈیا سے رجوع کر سکتے ہیں۔',
          ],
        },
        {
          title: 'اگر آپ کی عمر 18 سال سے کم ہے',
          points: [
            'یہ سائٹ صرف والدین یا سرپرست کی رضامندی سے استعمال کریں۔ وہ ہمیں لکھ کر آپ کی معلومات دیکھ، درست یا حذف کروا سکتے ہیں۔',
            'ہم یہ نہیں دیکھتے کہ کم عمر لوگ دوسری سائٹوں پر کیا کرتے ہیں، اور ان کی دلچسپی کے مطابق اشتہار نہیں چنتے۔',
          ],
        },
        {
          title: 'آپ کے آلے پر محفوظ',
          points: [
            'آپ کا سائن اِن اور زبان کا انتخاب۔ ہم نگرانی کرنے والی کوکیز نہیں لگاتے۔ جب آپ اشتہار دیکھیں تو Google کوکیز لگا سکتا ہے۔',
          ],
        },
        {
          title: 'حفاظت اور تبدیلیاں',
          points: [
            'رابطہ خفیہ شکل میں ہوتا ہے، فائلیں نجی ہیں اور ایسے لنک سے کھلتی ہیں جن کی مدت ختم ہو جاتی ہے، اور سائٹ کا انتظام صرف وہ ایڈمن کر سکتے ہیں جو سائن اِن کا دوسرا مرحلہ مکمل کریں۔ کوئی نظام مکمل محفوظ نہیں۔ اگر کسی لیک کا اثر آپ پر پڑے تو ہم آپ کو اور ڈیٹا پروٹیکشن بورڈ کو بتائیں گے۔',
            'اگر اس صفحے میں کوئی اہم تبدیلی ہو تو نافذ ہونے سے پہلے سائٹ پر اعلان کیا جائے گا۔',
          ],
        },
      ],
    },
    terms: {
      intro:
        'اس سائٹ کے استعمال کا مطلب ہے کہ آپ ان شرائط سے متفق ہیں۔ یہ ایک آزاد منصوبہ ہے، کسی یونیورسٹی، کالج یا بورڈ کی سروس نہیں۔',
      sections: [
        {
          title: 'مواد',
          points: [
            'شائع ہونے سے پہلے ایک شخص مواد کی جانچ کرتا ہے، پھر بھی غلطی ہو سکتی ہے۔ اسے اپنے کالج کے مواد سے ملا کر دیکھیں۔',
            'ماڈل پیپر اور فرضی امتحان ہماری ٹیم نے مشق کے لیے بنائے ہیں۔ یہ سرکاری نہیں اور امتحان کی پیش گوئی نہیں کرتے۔',
            'مواد کے حقوق اسے بنانے والے کے پاس رہتے ہیں۔ اسے اپنی پڑھائی کے لیے استعمال کریں، فروخت نہ کریں۔',
          ],
        },
        {
          title: 'آپ کا اکاؤنٹ',
          points: [
            'درست معلومات دیں اور اپنا پاس ورڈ کسی کو نہ بتائیں۔ آپ کے اکاؤنٹ سے جو کچھ ہو اس کے ذمہ دار آپ ہیں۔',
            'ایک ہی اکاؤنٹ استعمال کریں اور کسی اور کا روپ نہ دھاریں۔',
            'اگر آپ کی عمر 18 سال سے کم ہے تو آپ کی طرف سے والدین یا سرپرست کا ان شرائط سے متفق ہونا ضروری ہے۔',
            'بیج اس سائٹ پر سرگرمی دکھاتے ہیں۔ یہ سند نہیں ہیں۔',
          ],
        },
        {
          title: 'جو آپ اپ لوڈ کرتے ہیں',
          points: [
            'حقوق آپ ہی کے رہتے ہیں۔ آپ ہمیں بلا معاوضہ اجازت دیتے ہیں کہ ہم فائل محفوظ کریں، جانچیں، آپ کے نام سے یہاں شائع کریں اور دوسروں کو پڑھائی کے لیے ڈاؤن لوڈ کرنے دیں۔',
            'آپ تصدیق کرتے ہیں کہ یہ آپ نے بنایا ہے یا آپ اسے شیئر کر سکتے ہیں، اور یہ اپ لوڈ کے اصولوں کے مطابق ہے۔ اگر آپ کے اپ لوڈ کی وجہ سے کسی کا جائز دعویٰ ہو تو اس کے جواب دہ آپ ہیں۔',
            'آپ کسی بھی وقت اپنا مواد ہٹوا سکتے ہیں۔ جو نقلیں لوگ ڈاؤن لوڈ کر چکے ہوں وہ واپس نہیں لی جا سکتیں۔',
          ],
        },
        {
          title: 'کیا منع ہے',
          points: [
            'ایسا مواد اپ لوڈ کرنا جسے شیئر کرنے کا آپ کو حق نہیں، یا جو اپ لوڈ کے اصولوں کے خلاف ہو۔',
            'کوئی بھی غیر قانونی، فحش، نفرت انگیز، گمراہ کن یا بچوں کے لیے نقصان دہ چیز، یا جس میں وائرس ہو۔',
            'لوگوں کو ہراساں کرنا، یا شکایت، درخواست یا شیئر کرنے کی سہولت سے انہیں تنگ کرنا۔',
            'پوری سائٹ کی نقل اتارنا، اس کی حدوں سے بچ نکلنا، کسی کی کمائی کے لیے اشتہاروں پر کلک کرنا یا سائٹ میں گھسنے کی کوشش کرنا۔',
          ],
        },
        {
          title: 'شکایات اور مواد ہٹوانا',
          points: [
            'مواد کے صفحے پر مسئلے کی اطلاع دینے کا بٹن استعمال کریں، یا نیچے دیے گئے پتے پر لکھیں۔ اگر آپ کے حقوق متاثر ہوں تو صفحے کا پتہ دیں اور بتائیں کہ کیا آپ کا ہے اور کس بنیاد پر۔',
            'ہم تحریری شکایت ملنے کی تصدیق 24 گھنٹے میں کرتے ہیں اور اسے 7 دن میں نمٹاتے ہیں۔ نجی تصویروں سے متعلق شکایات سب سے پہلے دیکھی جاتی ہیں۔',
            'اگر آپ ہمارے فیصلے سے متفق نہ ہوں تو 30 دن کے اندر حکومتِ ہند کی گریوینس اپیلٹ کمیٹی میں اپیل کر سکتے ہیں۔',
          ],
        },
        {
          title: 'ہم کیا کر سکتے ہیں',
          points: [
            'ہم مواد نامنظور کر سکتے یا ہٹا سکتے ہیں، اور شرائط توڑنے والا اکاؤنٹ معطل کر سکتے ہیں۔ آپ کو وجہ بتائی جاتی ہے اور آپ اس بارے میں ہمیں لکھ سکتے ہیں۔',
            'تھوڑے وقت میں ایک شخص کتنا اپ لوڈ، ڈاؤن لوڈ یا شیئر کر سکتا ہے اس کی حد ہے، تاکہ سائٹ سب کے لیے چلتی رہے۔',
            'سائٹ مفت ہے اور اس پر اشتہار ہو سکتے ہیں۔ یہ بدل سکتی ہے، دستیاب نہ ہو یا بند بھی ہو سکتی ہے۔ ضروری چیزوں کی اپنی نقل رکھیں۔',
          ],
        },
        {
          title: 'ذمہ داری اور قانون',
          points: [
            'ہم سائٹ احتیاط سے چلاتے ہیں، مگر یہ جیسی ہے ویسی پیش کی جاتی ہے۔ جہاں تک قانون اجازت دے، ہم امتحان کے نتائج، مواد کی غلطیوں یا سائٹ کے دستیاب نہ ہونے سے ہونے والے نقصان کے ذمہ دار نہیں۔',
            'دوسری سائٹوں کے لنک ایسی سروسز پر لے جاتے ہیں جو ہمارے اختیار میں نہیں۔',
            'بھارت کے قوانین لاگو ہوتے ہیں۔',
            'اگر ان شرائط میں کوئی اہم تبدیلی ہو تو سائٹ پر اعلان کیا جائے گا۔ اس کے بعد سائٹ استعمال کرنے کا مطلب نئی شرائط قبول کرنا ہے۔',
          ],
        },
      ],
    },
    guidelines: {
      intro:
        'اچھے اپ لوڈ سے دوسرے طلبہ کا وقت بچتا ہے۔ شائع ہونے سے پہلے ہر اپ لوڈ ایک شخص جانچتا ہے۔',
      sections: [
        {
          title: 'خوش آمدید',
          points: [
            'وہ نوٹس جو آپ نے خود لکھے، یا جنہیں شیئر کرنے کی اجازت لکھنے والے نے دی ہو۔',
            'صاف، مکمل اور پڑھنے کے قابل PDF فائلیں، جو سیدھی ہوں۔',
            'درست یونیورسٹی، مضمون اور سمسٹر، اور ایسا عنوان جس سے پتا چلے کہ اندر کیا ہے۔',
          ],
        },
        {
          title: 'قبول نہیں',
          points: [
            'اسکین یا نقل کی گئی درسی کتابیں، اور قیمتاً ملنے والا کورس کا مواد۔',
            'ایسے امتحان کے پرچے جو ابھی ختم نہیں ہوا، یا جو طلبہ کو جاری نہیں کیے گئے۔',
            'ذاتی معلومات والی کوئی چیز: رول نمبر، نمبرات، فون نمبر، دستخط یا لوگوں کی تصویریں۔',
            'اشتہار، ٹیوشن کے رابطے یا دوسرے گروپس کے لنک۔',
            'کسی اور کی تحریر جسے اپنا بتا کر پیش کیا جائے۔',
          ],
        },
        {
          title: 'اپ لوڈ سے پہلے',
          points: [
            'فائل ایک بار کھول کر ہر صفحہ دیکھ لیں۔',
            'نام، رول نمبر اور دستخط چھپا دیں یا ہٹا دیں۔',
            'تفصیل میں لکھیں کہ مواد کہاں سے آیا۔ اس سے جانچ جلدی ہوتی ہے۔',
          ],
        },
        {
          title: 'اپ لوڈ کے بعد',
          points: [
            'ایڈمن فائل کھول کر یا تو اسے شائع کرتا ہے یا وجہ بتا کر نامنظور کرتا ہے۔ آپ کو اطلاع ملتی ہے، اور آپ اسے درست کر کے دوبارہ اپ لوڈ کر سکتے ہیں۔',
            'شائع شدہ مواد پر آپ کا نام ہوتا ہے اور آپ معاونین کے صفحے پر نظر آتے ہیں۔',
            'جو بار بار یہ اصول توڑے، اس سے اپ لوڈ کرنے کا حق واپس لیا جا سکتا ہے۔',
          ],
        },
        {
          title: 'اگر کچھ غلط ہو',
          points: [
            'مواد کے صفحے پر مسئلے کی اطلاع دینے کا بٹن استعمال کریں۔ ذاتی معلومات اور اجازت سے متعلق اطلاعات پہلے دیکھی جاتی ہیں۔',
            'اگر یہاں شائع کسی چیز کے حقوق آپ کے پاس ہیں تو اس کا پتہ لکھ کر ہمیں بھیجیں، ہم اسے دیکھیں گے۔',
          ],
        },
      ],
    },
  },
};
