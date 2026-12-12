// ─────────────────────────────────────────────────────────────
// Sub-categories for the storefront.
//
// The catalogue stores one `category` string per product ("الأدوية والعلاجات -
// الجلدية"), and the storefront builds its category tree by splitting that
// string on " - ". So every product needs a truthful "Parent - Child" value.
// This module is the single source of truth for that:
//
//   1. products that already carry a child in the DB keep it untouched,
//   2. the rest are matched against the rules below (product name + brand),
//   3. anything the rules cannot place goes to "منتجات أخرى" inside its own
//      parent — never to a made-up sub-category.
//
// The taxonomy was built from the real catalogue (17,545 products read from the
// live API on 2026-12-11): every sub-category below exists because products of
// that type really are in the catalogue. It is additive only — nothing here
// hides, renames or deletes a product, and `category` in the DB is never
// changed by the API.
// ─────────────────────────────────────────────────────────────

const SEP = ' - ';

// Arabic sub-category name -> English label (the site is bilingual).
const LABELS = {};

const subs = (list) =>
  list.map(([ar, en]) => {
    LABELS[ar] = en;
    return ar;
  });

const TAXONOMY = {
  'العناية بالبشرة': subs([
    ['غسول ومنظفات الوجه', 'Face Cleansers & Toners'],
    ['سيرومات وعلاجات البشرة', 'Serums & Treatments'],
    ['ماسكات الوجه', 'Face Masks'],
    ['واقي الشمس', 'Sunscreen'],
    ['مرطبات وكريمات الوجه', 'Face Moisturizers & Creams'],
    ['العناية بالعين والشفاه', 'Eye & Lip Care'],
    ['تفتيح وتوحيد اللون', 'Whitening & Even Tone'],
    ['مرطبات الجسم', 'Body Moisturizers'],
    ['الاستحمام والصابون', 'Bath & Soap'],
    ['العناية باليدين والقدمين', 'Hand & Foot Care'],
    ['منتجات أخرى', 'Other'],
  ]),
  'الفيتامينات والمكملات': subs([
    ['فيتامينات متعددة', 'Multivitamins'],
    ['فيتامين د والكالسيوم والعظام', 'Vitamin D, Calcium & Bones'],
    ['فيتامين سي والزنك والمناعة', 'Vitamin C, Zinc & Immunity'],
    ['فيتامينات ب وحمض الفوليك', 'B Vitamins & Folic Acid'],
    ['الحديد والدم', 'Iron & Blood Health'],
    ['أوميغا 3 وصحة القلب', 'Omega-3 & Heart Health'],
    ['الشعر والبشرة والأظافر', 'Hair, Skin & Nails'],
    ['صحة المرأة والحمل', "Women's Health & Pregnancy"],
    ['صحة الرجال والطاقة', "Men's Health & Energy"],
    ['الهضم والبروبيوتيك', 'Digestion & Probiotics'],
    ['إنقاص الوزن والتغذية الرياضية', 'Weight Management & Sports Nutrition'],
    ['أحماض أمينية ومركبات داعمة', 'Amino Acids & Support Compounds'],
    ['أعشاب ومستخلصات', 'Herbs & Extracts'],
    ['منتجات أخرى', 'Other'],
  ]),
  'العناية الشخصية': subs([
    ['شامبو وبلسم', 'Shampoo & Conditioner'],
    ['زيوت وكريمات الشعر', 'Hair Oils & Creams'],
    ['ماسكات وسيرومات الشعر', 'Hair Masks & Serums'],
    ['الحلاقة وإزالة الشعر', 'Shaving & Hair Removal'],
    ['الفوط الصحية والعناية النسائية', 'Feminine Care'],
    ['الصابون والاستحمام', 'Soap & Bath'],
    ['العناية بالبشرة والجسم', 'Skin & Body Care'],
    ['منتجات أخرى', 'Other'],
  ]),
  'الأم والطفل': subs([
    ['حفاضات ومناديل مبللة', 'Diapers & Wipes'],
    ['ألبان وأغذية الأطفال', 'Infant Formula & Baby Food'],
    ['شامبو وغسول الأطفال', 'Baby Shampoo & Bath'],
    ['العناية بشعر الأطفال', 'Baby Hair Care'],
    ['كريمات ولوشن الأطفال', 'Baby Creams & Lotions'],
    ['عطور وكولونيا الأطفال', 'Baby Cologne & Fragrance'],
    ['أدوات الرضاعة واللهايات', 'Feeding & Pacifiers'],
    ['العناية بالأم', 'Mother Care'],
    ['منتجات أخرى', 'Other'],
  ]),
  'المستلزمات اليومية': subs([
    ['مزيلات العرق', 'Deodorants'],
    ['العناية بالفم والأسنان', 'Oral Care'],
    ['دعامات وأحزمة طبية', 'Braces & Supports'],
    ['أجهزة قياس طبية', 'Medical Devices'],
    ['رعاية كبار السن ومستلزمات المرضى', 'Elderly & Patient Care'],
    ['قطن وضمادات وإسعافات أولية', 'Cotton, Bandages & First Aid'],
    ['مستلزمات منزلية', 'Home Essentials'],
    ['منتجات أخرى', 'Other'],
  ]),
};

const OTHER = 'منتجات أخرى';

// ── Rules: first match wins, so specific types come before general ones. ──
const R = (sub, ...pats) => ({ sub, re: new RegExp(pats.join('|'), 'i') });

const RULES = {
  'العناية بالبشرة': [
    R('واقي الشمس', 'واقي\\s*(من\\s*)?الشمس', 'واقى\\s*(من\\s*)?الشمس', 'صن\\s*سكرين', 'sunscreen', 'sun\\s*block', 'spf\\s*\\d', 'ألترا\\s*سكرين', 'الترا سكرين'),
    R('ماسكات الوجه', 'ماسك', '\\bmask\\b', '\\bmasks\\b', 'ورقي'),
    R('غسول ومنظفات الوجه', 'غسول\\s*وجه', 'غسول\\s*للوجه', 'غسول\\s*الوجه', 'منظف\\s*وجه', 'فوم\\s*غسول', 'غسول\\s*رغوي', 'ماء\\s*ميسيلار', 'ميسيلار', 'تونر', 'micellar', 'toner', 'cleanser', 'cleansing', 'facial\\s*(foam|wash)', 'face\\s*wash', 'غسول ومقشر'),
    R('سيرومات وعلاجات البشرة', 'سيروم', 'سيرم', 'أمبول', 'امبول', 'ampoule', 'serum', 'مقشر', 'peeling', 'لاصقات', 'لاصق\\s*الحبوب', 'باتش', '\\bpatch', 'هيالورونيك', 'hyaluronic', 'retinol', 'ريتينول', 'glycolic', 'جليكوليك', 'salicylic', 'ساليسيليك', 'نياسيناميد', 'niacinamide', 'peptide', 'power\\s*liquid', 'essence', 'مصل', 'معلق', 'suspension', 'أزيلايك', 'azelaic', 'سكراب\\s*وجه'),
    R('العناية بالعين والشفاه', 'كريم\\s*(ال)?عين', 'كريم\\s*للعين', 'eye\\s*(cream|gel|serum|contour)', 'contour', 'مرطب\\s*شفاه', 'بلسم\\s*شفاه', 'lip\\s*(balm|care|tint)', 'أحمر\\s*شفاه', 'شفاه'),
    R('تفتيح وتوحيد اللون', 'تفتيح', 'مفتح', 'تبييض', 'مبيض', 'whitening', 'lightening', 'brightening', 'dark\\s*spot', 'تصبغات', 'بقع\\s*داكنة', 'توحيد\\s*اللون', 'even\\s*tone'),
    R('العناية باليدين والقدمين', 'كريم\\s*(ال)?يدين', 'كريم\\s*(ال)?يد', 'hand\\s*cream', 'كريم\\s*(ال)?قدم', 'كريم\\s*(ال)?كعوب', 'foot\\s*cream', 'heel', 'كعوب', 'قدمين', 'للقدم', 'يدين والكعبين'),
    R('الاستحمام والصابون', 'شاور', 'shower', 'جل\\s*استحمام', 'غسول\\s*جسم', 'body\\s*wash', 'صابون', 'soap', 'غسول\\s*(ال)?يدين', 'غسول سائل', 'hand\\s*wash', 'كريم\\s*حمام', 'حمام\\s*كريم', 'hammam', 'body\\s*scrub', 'مقشر\\s*جسم', 'مقشر\\s*للجسم', 'سكراب', 'غسول\\s*غني', 'غسول\\s*مهبلي', 'غسول\\s*لطيف', 'غسول\\s*للجسم'),
    R('مرطبات الجسم', 'body\\s*milk', 'body\\s*lotion', 'body\\s*cream', 'body\\s*moisturizer', 'body\\s*butter', 'body\\s*oil', 'لوشن\\s*(ال)?جسم', 'كريم\\s*(ال)?جسم', 'مرطب\\s*(ال)?جسم', 'زبدة\\s*(ال)?جسم', 'زيت\\s*(ال)?جسم', 'stretch\\s*marks', 'تشققات', 'سترتش', 'سيلوليت', 'cellulite', 'لوشن', 'lotion'),
    R('مرطبات وكريمات الوجه', 'كريم', 'cream', 'مرطب', 'moistur', 'face\\s*(cream|gel)', 'day\\s*cream', 'night\\s*cream', 'سوبريم', 'emollient', 'مطري', 'بلسم', 'balm', 'جل', '\\bgel\\b', 'سكين', 'skin'),
  ],
  'الفيتامينات والمكملات': [
    R('إنقاص الوزن والتغذية الرياضية', 'سليم', 'slim', 'رجيم', 'دايت', 'diet', 'فيت\\s*برن', 'fat\\s*burn', 'burner', 'l\\s*-?\\s*carnitine', 'كارنتين', 'كارنيتين', '\\bcla\\b', 'أورليستات', 'orlistat', 'شيتوكال', 'شاي\\s*أخضر', 'green\\s*(tea|coffee)', 'قهوة\\s*خضراء', 'جارسيا', 'garcinia', 'chromax', 'كروماكس', 'كروم', 'apple\\s*cider', 'whey', 'واي', 'بروتين', 'protein', 'creatine', 'كرياتين', 'amino', 'أحماض\\s*أمينية', '\\bbcaa\\b', 'glutamine', 'جلوتامين', 'mass\\s*gainer', 'تضخيم', 'pre\\s*workout', 'nitric', 'arginine', 'أرجينين', '\\bzma\\b', 'هيدرات', 'hydrate', 'electrolyte', 'إلكتروليت', 'أملاح', 'املاح', 'معالجة\\s*الجفاف', 'rehydrat', 'محلول\\s*فموي', 'oral\\s*solution'),
    R('صحة المرأة والحمل', 'prenatal', 'بريناتال', 'pregnacare', 'بريجناكار', 'pregna', 'حمل', 'الحمل', 'مرضع', 'الرضاعة', 'folic\\s*acid', 'حمض\\s*الفوليك', 'فوليك', 'folate', 'ميثيلفولات', 'methylfolate', 'سن\\s*اليأس', 'menopau', 'fertil', 'خصوبة', 'تبويض', 'ovulation', 'للنساء', 'women', 'woman', 'فيم'),
    R('صحة الرجال والطاقة', 'للرجال', '\\bman\\b', '\\bmans\\b', '\\bmen\\b', "men's", 'vigor', 'فيجور', 'تستوستيرون', 'testosterone', 'saw\\s*palmetto', 'ساو\\s*بالميتو', 'بالميتو', 'جينسينج', 'ginseng', 'energy', 'طاقة', 'منشط', 'royal\\s*jelly', 'رويال\\s*جيلي', 'غذاء\\s*ملكات'),
    R('الهضم والبروبيوتيك', 'probiotic', 'بروبيوتيك', 'lactase', 'لاكتاز', 'إنزيمات', 'انزيمات', 'enzymes', 'digest', 'هضم', 'قولون', 'colic', 'إمساك', 'امساك', 'laxative', 'ملين', 'fiber', 'fibre', 'ألياف', 'الياف', 'metapsin', 'ميتابسين'),
    R('أوميغا 3 وصحة القلب', 'أوميجا', 'اوميجا', 'أوميغا', 'اوميغا', 'omega', 'fish\\s*oil', 'زيت\\s*السمك', 'كود\\s*ليفر', 'cod\\s*liver', 'co-?\\s*q10', 'قلب', 'heart', 'كوليسترول', 'cholesterol', '\\bdha\\b', '\\bepa\\b'),
    R('فيتامين د والكالسيوم والعظام', 'فيتامين\\s*د', 'فيتامين\\s*دى', 'vitamin\\s*d', '\\bd3\\b', '\\bd-?dep\\b', 'فيدروب', 'vidrop', 'd\\s*-?\\s*drops', 'دروبس', 'كالسيوم', 'calcium', 'calci', 'عظام', 'bone', 'osteocare', 'أوستيوكير', 'مفاصل', 'joint', 'غضاريف', 'cartilage', 'ماغنسيوم', 'مغنيسيوم', 'magnes', 'زنك', 'zinc'),
    R('الحديد والدم', 'حديد', 'iron', 'ferro', 'ferr', 'فيروديب', 'sideral', 'سيديرال', 'هيموجلوبين', 'أنيميا', 'انيميا', 'anemia', '\\bblood\\b', '\\bدم\\b'),
    R('فيتامين سي والزنك والمناعة', 'فيتامين\\s*سي', 'vitamin\\s*c', '\\bvit\\s*c\\b', 'مناعة', 'immun', 'إيمون', 'ايمون', 'propolis', 'بروبوليس', 'عكبر', 'إشنسا', 'echinacea', 'أستراجالوس', 'زعتر', 'وقاية', 'protect', 'بروتكت'),
    R('فيتامينات ب وحمض الفوليك', 'فيتامين\\s*ب', 'vitamin\\s*b', '\\bb\\s*complex\\b', '\\bb-?complex\\b', '\\bb12\\b', '\\bb\\s*12\\b', '\\bb6\\b', '\\bb\\s*6\\b', '\\bb1\\b', '\\bb2\\b', 'نيوروفيت', 'neurovit', 'neurobion', 'نيوروبيون', 'ثيامين', 'ريبوفلافين', 'كوبالامين'),
    R('الشعر والبشرة والأظافر', 'شعر', 'hair', 'أظافر', 'اظافر', 'nails', 'كولاجين', 'collagen', 'بيوتين', 'biotin', 'silica', 'سيليكا', 'pantogar', 'بانتوجار'),
    R('أحماض أمينية ومركبات داعمة', 'lysine', 'ليسين', 'taurine', 'تورين', 'tyrosine', 'تيروزين', 'tryptophan', 'تريبتوفان', 'gaba', 'غابا', 'htp', 'dmae', 'msm', 'lipoic', 'ليبويك', 'glutathione', 'جلوتاثيون', 'paba', 'betaine', 'بيتين', 'berberine', 'بربرين', 'choline', 'كولين', 'inositol', 'إينوزيتول', 'اينوزيتول', 'glutamine', 'جلوتامين', 'arginine', 'أرجينين', 'carnitine', 'كارنتين', 'resveratrol', 'ريسفيراترول', 'quercetin', 'كيرسيتين', 'bromelain', 'بروميلين', 'pepsin', 'أحماض'),
    R('أعشاب ومستخلصات', 'كرانبيري', 'cranberry', 'أعشاب', 'اعشاب', 'herb', 'مستخلص', 'extract', 'شاي', '\\btea\\b', 'بذور', 'seed', 'حبة\\s*البركة', 'black\\s*seed', 'حلبة', 'fenugreek', 'مورينجا', 'moringa', 'سبيرولينا', 'spirulina', 'كلوريلا', 'chlorella', 'زنجبيل', 'كركم', 'turmeric', 'curcumin', 'ميلاتونين', 'melatonin', 'نوم', 'sleep'),
    R('فيتامينات متعددة', 'نياسين', 'niacin', 'ريبوفلافين', 'riboflavin', 'سيلينيوم', 'selenium', 'بوتاسيوم', 'potassium', 'نحاس', 'copper', 'يود', 'iodine', 'vitamin\\s*e', 'vitamin\\s*k', 'بانتوثينيك', 'pantothenic', 'جاميز', 'gumm', 'متعدد', 'multi', 'سنترم', 'centrum', 'supradyn', 'سوبرادين', 'فيتامينات', 'فيتامين', 'vitamin', '\\bvit\\b', 'مكمل', 'supplement', 'nutri', 'نوترى', 'نوتري', 'كبسولة', '\\bcap\\b', 'قرص', '\\btab', 'أقراص', 'اقراص', 'أكياس', 'اكياس', 'sachet', 'شراب', 'syrup', 'أمبول', 'vital', 'فيتال'),
  ],
  'العناية الشخصية': [
    R('الفوط الصحية والعناية النسائية', 'فوط', 'pads?\\b', 'sanitary', 'always', 'molped', 'freshdays', 'private', 'kotex', 'سليبى', 'slipy', 'غسول\\s*مهبلي'),
    R('الحلاقة وإزالة الشعر', 'حلاقة', 'shav', 'gillette', 'جيلت', 'razor', 'شفرات', '\\bblade', 'شمع', '\\bwax', 'إزالة\\s*الشعر', 'ازالة الشعر', 'depil', '\\bnair\\b', '\\bveet\\b', 'مزيل\\s*شعر'),
    R('شامبو وبلسم', 'شامبو', 'shampoo', 'بلسم', 'conditioner', 'غسول\\s*شعر'),
    R('ماسكات وسيرومات الشعر', 'ماسك', '\\bmask\\b', 'سيروم', 'سيرم', 'serum', 'أمبول', 'ampoule', 'زيت\\s*(ال)?شعر', 'hair\\s*oil', 'أرجان', 'argan', 'حمام\\s*كريم', 'كريم\\s*حمام', 'ليف\\s*-?\\s*إن', 'leave-?in', 'سبراي', 'spray', 'تونيك', 'tonic', 'بوستر', 'booster', 'منك', 'mink', 'جوز\\s*الهند', 'coconut', 'فيال', 'vial', 'hair\\s*food'),
    R('زيوت وكريمات الشعر', 'كريم', 'cream', 'جل', '\\bgel\\b', 'موس', 'mousse', 'تصفيف', 'styling', 'حناء', 'حنّا', 'henna', 'صبغ', 'hair\\s*color', 'كيراتين', 'keratin', 'بروتين', 'فرد', 'زيت', 'oil'),
    R('الصابون والاستحمام', 'صابون', 'soap', 'شاور', 'shower', 'جل\\s*استحمام', 'body\\s*wash', 'غسول\\s*جسم', 'غسول\\s*يدين', 'hand\\s*wash'),
    R('العناية بالبشرة والجسم', 'splash', 'سبلاش', 'غسول', 'cleanser', 'لوشن', 'lotion', 'مرطب', 'moistur', 'مزيل\\s*عرق', 'deodorant', 'بخاخ', 'عطر', 'perfume', 'كولونيا', 'cologne', 'زيت\\s*جسم', 'سكراب', 'مقشر'),
  ],
  'الأم والطفل': [
    R('حفاضات ومناديل مبللة', 'حفاض', 'diaper', 'مناديل', 'wipes?\\b', 'مبللة', 'مبلله', 'بانتس', 'pants', 'بامبرز', 'pampers', 'molfix', 'مولفيكس', 'baby\\s*joy', 'fine\\s*baby', 'هابيز', 'happies', 'sanita'),
    R('شامبو وغسول الأطفال', 'شامبو', 'shampoo', 'غسول', '\\bbath\\b', '\\bwash\\b', 'استحمام', 'بابل\\s*باث', 'bubble', 'صابون', 'soap', '\\d\\s*in\\s*1', 'شاور', 'shower'),
    R('العناية بشعر الأطفال', 'شعر', 'hair', 'كيرلي', 'curl', 'ليف\\s*-?\\s*إن', 'leave-?in', 'تصفيف', 'styling', 'سبراي', 'spray', 'mist', 'فك\\s*التشابك', 'detangl'),
    R('عطور وكولونيا الأطفال', 'كولونيا', 'cologne', 'عطر', 'perfume', 'برفان', 'برفيوم'),
    R('أدوات الرضاعة واللهايات', 'ببرونة', 'رضاعة', '\\bbottle', 'لهاية', 'pacifier', '\\bteat\\b', 'حلمة', 'شفاطة', 'معقم', 'sterili'),
    R('ألبان وأغذية الأطفال', 'لبن', 'milk', 'حليب', 'formula', 'مرحلة', 'stage', 'سيريلاك', 'cerelac', 'برطمان', '\\bjar\\b', 'cereal', 'سيريال', 'غذاء', 'عصيدة', 'مهروس', 'puree', 'زبادي', 'yoghurt', 'عصير', 'juice', 'ألبان', 'بسكويت', 'biscuit'),
    R('كريمات ولوشن الأطفال', 'كريم', 'cream', 'لوشن', 'lotion', 'مرطب', 'moistur', 'زيت', 'oil', 'مرهم', 'ointment', 'بودرة', 'powder', 'مهدئ', 'بلسم', 'conditioner', 'سيروم', 'serum', 'ماسك', 'mask'),
    R('العناية بالأم', 'فوط\\s*رضاعة', 'breast', 'مشد', 'بطن', 'حامل', 'الحمل', 'ولادة', 'mother', 'mom\\b', 'mum\\b'),
  ],
  'المستلزمات اليومية': [
    R('مزيلات العرق', 'ديوسنس', 'deosense', 'مزيل\\s*(ال)?عرق', 'مضاد\\s*(لل)?تعرق', 'deodorant', 'anti-?perspirant', 'roll-?\\s*on', 'رول\\s*-?\\s*أون', 'رول\\s*-?\\s*اون', 'ستيك\\s*مضاد', '\\bdeo\\b', 'body\\s*spray', 'سبراي\\s*جسم'),
    R('العناية بالفم والأسنان', 'معجون\\s*أسنان', 'معجون\\s*اسنان', 'toothpaste', 'فرشاة\\s*أسنان', 'فرشاة\\s*اسنان', 'فرشات\\s*أسنان', 'toothbrush', 'غسول\\s*فم', 'mouthwash', 'خيط\\s*أسنان', 'dental', 'أسنان', 'اسنان', 'tooth', 'denture', 'طقم\\s*أسنان', 'سواك', 'مسواك'),
    R('دعامات وأحزمة طبية', 'دعامة', 'دعامات', 'حزام', 'مشد', '\\bbrace', '\\bsupport', 'immobilizer', 'lumbosacral', 'كورسيه', 'جبس', 'جبيرة', 'splint', 'collar', 'ركبة', '\\bknee', 'معصم', 'wrist', 'كاحل', 'ankle', 'كتف', 'shoulder', 'insole', 'فرش\\s*طبي', 'جوارب', 'compression', 'دعام'),
    R('أجهزة قياس طبية', 'جهاز', 'device', 'ميزان', '\\bscale', 'ترمومتر', 'thermometer', 'ضغط', 'pressure', 'medisana', 'beurer', 'أوكسي', 'oximeter', 'glucose', 'nebuli', 'نيبولايزر', 'بخار', 'humidi', 'inhaler', 'سماعة\\s*طبية', 'stethoscope', 'مساج', 'massag', 'حرارة'),
    R('رعاية كبار السن ومستلزمات المرضى', 'حفاضات\\s*كبار', 'adult\\s*diaper', 'أندر\\s*-?\\s*باد', 'under-?\\s*pad', 'فرشات\\s*حماية', 'واقي\\s*سرير', 'مناديل\\s*للكبار', 'كبار\\s*السن', 'elderly', 'سرير\\s*طبي', 'كرسي\\s*متحرك', 'wheelchair', 'عكاز', 'crutch', 'walker', 'مشاية'),
    R('قطن وضمادات وإسعافات أولية', 'قطن', 'cotton', 'شاش', 'gauze', 'ضمادة', 'ضمادات', 'bandage', 'لاصق', 'plaster', 'adhesive', 'مطهر', 'antiseptic', 'كحول', 'alcohol', 'سرنج', 'syringe', 'حقن', 'needle', 'إبرة', 'ابرة', 'كمامة', '\\bmask\\b', 'قفاز', 'glove', 'كمادات', 'ice\\s*pack', 'hot\\s*pack', 'رباط', 'بلاستر', 'ديتول', 'dettol'),
    R('مستلزمات منزلية', 'منزل', '\\bhome\\b', 'معطر', 'air\\s*freshener', 'منظف', 'cleaner', 'مبيد', 'insect', 'صيبان', 'ناموس', 'مناديل', 'tissue', 'محارم', 'أكياس', 'اكياس', 'شمع', 'candle', 'فوط', '\\bpads?\\b'),
  ],
};

// ── Drug sub-categories that already exist in the catalogue ──
const DRUG_SUBS = [
  'الجلدية', 'مضادات حيوية', 'مسكنات وخوافض حرارة', 'الأعصاب والنفسية',
  'القلب والضغط', 'الجهاز الهضمي', 'البرد والكحة والجهاز التنفسي', 'السكري',
  'الأنف والأذن والحنجرة', 'الكوليسترول والدهون', 'المسالك البولية والنساء',
  'العظام والمفاصل', 'الغدة والهرمونات', 'الحساسية', 'العيون', 'أدوية الأورام',
];

const DRUG_RULES = [
  R('أدوية الأورام', 'أورام', 'سرطان', 'كيماوي', 'onco', 'chemotherap', 'methotrexate', 'ميثوتريكسات', 'tamoxifen', 'letrozole', 'imatinib', 'herceptin', 'trastuzumab'),
  R('العيون', 'قطرة\\s*عين', 'قطرة\\s*للعيون', 'قطرة\\s*عيون', 'eye\\s*drop', 'ophthalmic', 'عيون', 'للعيون', 'دموع\\s*صناعية', 'artificial\\s*tears', 'glaucoma', 'زرق', 'عدسات', 'lens', 'renu', 'أوبتي\\s*فري', 'opti-?free'),
  R('الأنف والأذن والحنجرة', 'نقط\\s*أنف', 'نقط\\s*انف', 'بخاخ\\s*أنف', 'بخاخ\\s*انف', 'nasal', '\\bnose\\b', 'أنف', 'انف', 'أذن', 'اذن', 'ear\\s*drop', 'قطرة\\s*أذن', 'قطرة\\s*اذن', 'حنجرة', 'throat', 'أوتريفين', 'otrivin', 'الجيوب', 'sinus'),
  R('الغدة والهرمونات', 'ثيروكس', 'eltyrox', 'إلتروكسين', 'ليفوثيروكسين', 'levothyroxine', 'هرمون', 'hormone', 'غدة', 'thyroid', 'كورتيزون', 'cortisone', 'prednisolone', 'بريدنيزولون', 'برولاكتين', 'prolactin', 'dostinex', 'كابرجولين', 'decapeptyl', 'ديكابيبتيل'),
  R('الحساسية', 'كلاريتين', 'clarityne', 'زيرتك', 'zyrtec', 'لوراتادين', 'loratadine', 'سيتريزين', 'cetirizine', 'أليجرا', 'allegra', 'فيكسوفينادين', 'fexofenadine', 'كلورفينيرامين', 'chlorpheniramine', 'هيستامين', 'antihistamine', 'حساسية', 'allergy', 'telfast', 'تلفاست', 'ديسلوراتادين', 'xolair', 'زولير', 'omalizumab'),
  R('الكوليسترول والدهون', 'أتورفاستاتين', 'atorvastatin', 'روزوفاستاتين', 'rosuvastatin', 'سيمفاستاتين', 'simvastatin', 'كريستور', 'crestor', 'زوكور', 'zocor', 'كوليسترول', 'cholesterol', 'دهون', 'triglycer', 'فيبرات', 'fibrate', 'ezetimibe', 'إزيتيميب'),
  R('السكري', 'ميتفورمين', 'metformin', 'جلوكوفاج', 'glucophage', 'إنسولين', 'انسولين', 'insulin', 'جانوفيا', 'januvia', 'سيتاجليبتين', 'sitagliptin', 'جليمبريد', 'glimepiride', 'أماريل', 'amaryl', 'داباجليفلوزين', 'dapagliflozin', '\\bسكر\\b', 'diabet', 'glibenclamide', 'جليكلازيد', 'gliclazide', 'acarbose', 'أكربوز', 'empagliflozin', 'empaglifl'),
  R('القلب والضغط', 'أملوديبين', 'amlodipine', 'أتينولول', 'atenolol', 'بيسوبرولول', 'bisoprolol', 'ميتوبرولول', 'metoprolol', 'ليزينوبريل', 'lisinopril', 'إنالابريل', 'enalapril', 'فالسارتان', 'valsartan', 'لوسارتان', 'losartan', 'تلميسارتان', 'telmisartan', 'كونكور', 'concor', '\\btareg\\b', 'تاريج', 'أملور', 'amlore', '\\bamlo', 'نيفيديبين', 'nifedipine', 'ديجوكسين', 'digoxin', 'أسبوسيد', 'aspocid', 'بلافيكس', 'plavix', 'كلوبيدوجريل', 'clopidogrel', '\\bقلب\\b', 'heart', 'ذبحة', 'angina', 'arrhythm', 'نيترو', 'nitro', 'فورسيميد', 'furosemide', 'لازيكس', 'lasix', 'هيدروكلوروثيازيد', 'hydrochlorothiazide', 'كارفيديلول', 'carvedilol', 'ديلتيازيم', 'diltiazem', 'إيفابرادين', 'ivabradine', 'بروكورالان', 'procoralan', 'نيبيليت', 'nebilet', 'نيبيفولول', 'nebivolol'),
  R('الأعصاب والنفسية', 'سيرترالين', 'sertraline', 'فلوكستين', 'fluoxetine', 'باروكستين', 'paroxetine', 'إسيتالوبرام', 'escitalopram', 'أميتريبتيلين', 'amitriptyline', 'بريجابالين', 'pregabalin', 'جابابنتين', 'gabapentin', 'دوبامكس', 'dopamax', 'نفسي', 'مضاد\\s*الاكتئاب', 'antidepress', 'اكتئاب', 'depress', 'صرع', 'epilep', 'تشنج', 'convuls', 'دوبامين', 'dopamine', 'باركينسون', 'parkinson', 'ألزهايمر', 'alzheimer', 'ريبيرال', 'reberal', 'بيتاسيرك', 'betaserc', 'دوار', 'vertigo', 'صداع\\s*نصفي', 'migraine', 'سوماتريبتان', 'sumatriptan', 'أولانزابين', 'olanzapine', 'كويتيابين', 'quetiapine', 'ريسبيريدون', 'risperidone', 'زولبيديم', 'zolpidem', 'ميلاتونين', 'melatonin', '\\bنوم\\b', '\\bsleep\\b', 'أتوموكستين', 'atomoxetine', 'ميثيلفينيديت', 'methylphenidate', 'ليثيوم', 'lithium'),
  R('الجهاز الهضمي', 'أوميبرازول', 'omeprazole', 'بانتوبرازول', 'pantoprazole', 'pantolix', 'إيزوميبرازول', 'esomeprazole', 'لانزوبرازول', 'lansoprazole', 'رانيتيدين', 'ranitidine', 'فاموتيدين', 'famotidine', 'موتيليوم', 'motilium', 'دومبيريدون', 'domperidone', 'ميتوكلوبراميد', 'metoclopramide', '\\bقولون\\b', 'colon', 'معدة', 'stomach', 'gastric', 'حموضة', 'reflux', 'ارتجاع', 'إمساك', 'امساك', 'constipat', 'إسهال', 'اسهال', 'diarrh', 'لاكتيلوز', 'lactulose', 'دوسباتالين', 'duspatalin', 'ميبيفيرين', 'mebeverine', 'سبازمو', 'spasmo', 'بوسكوبان', 'buscopan', 'كريون', 'creon', 'غازات', '\\bgas\\b', 'كوليستيرامين', 'cholestyramine', 'سوكرالفات', 'sucralfate', 'هيوسين', 'hyoscine', 'fiber', 'ألياف', 'الياف', 'fybosen', 'فيبوسين'),
  R('البرد والكحة والجهاز التنفسي', 'كحة', 'cough', 'سعال', 'برونش', 'bronch', 'سالبوتامول', 'salbutamol', 'فنتولين', 'ventolin', 'asthma', 'ربو', 'إنفلونزا', 'انفلونزا', '\\bflu\\b', 'برد', 'cold', 'زكام', 'احتقان', 'بلغم', 'mucolytic', 'أمبروكسول', 'ambroxol', 'كاربوسيستين', 'carbocisteine', 'أوكسوميم', 'oxomemazine', 'ديكستروميثورفان', 'dextromethorphan', 'ديبوفين', 'ديفينهيدرامين', 'فيروس', 'antiviral', 'أوسيلتاميفير', 'oseltamivir', 'مونتيلوكاست', 'montelukast', 'سينجولير', 'singulair', 'زعتر', 'thyme'),
  R('المسالك البولية والنساء', 'ياز', '\\byaz\\b', 'مارفيلون', 'marvelon', 'جينيرا', 'gynera', 'ميكروجينون', 'microgynon', 'حبوب\\s*منع', 'contracept', 'بروجستيرون', 'progesterone', 'ديوفاستون', 'duphaston', 'كلوميفين', 'clomiphene', 'مسالك', 'urinary', 'بولية', '\\bبول\\b', 'cystitis', 'فيورادانتين', 'nitrofurantoin', 'تامسولوسين', 'tamsulosin', 'فيماستيريد', 'finasteride', 'بروستاتا', 'prostate', 'نساء', 'نسائية', 'مهبل', 'vaginal', 'كانستين', 'canesten', 'dienodiva', 'دينوديفا', 'femogesal', 'فيموجيسال', 'levitra', 'ليفيترا', 'sildenafil', 'تادالافيل', 'tadalafil', 'فياجرا', 'viagra'),
  R('العظام والمفاصل', 'كالسيوم', 'calcium', 'فيتامين\\s*د', 'vitamin\\s*d', 'عظام', 'bone', 'مفاصل', 'joint', 'غضروف', 'cartilage', 'جلاكوسامين', 'glucosamine', 'كوندرويتين', 'chondroitin', 'هشاشة', 'osteoporo', 'أوستيوكير', 'osteocare', 'كولاجين', 'collagen', 'مرخي\\s*عضلات', 'muscle\\s*relax', 'myogesic', 'ميوجيزيك'),
  R('الجلدية', 'كريم', 'مرهم', 'ointment', 'دهان', 'موضعي', 'لوشن', '\\bgel\\b', 'فطريات', 'fungal', 'antifungal', 'حكة', 'itching', 'إكزيما', 'eczema', 'صدفية', 'psoriasis', 'حبوب', '\\bacne\\b', 'جلد', '\\bskin', 'قمل', 'lice', 'جرب', 'scabies', 'ثآليل', 'warts', 'فيروكسال', 'fucicort', 'فيوسيدين', 'fucidin', 'بيتاديرم', 'بيثاديرم', 'بيتاميثازون', 'betamethasone', 'هيدروكورتيزون', 'hydrocortisone', 'كلوتريمازول', 'clotrimazole', 'ميكونازول', 'miconazole', 'تيربينافين', 'terbinafine', 'لاميزيل', 'lamisil', 'بنزويل', 'benzoyl', 'أدابالين', 'adapalene', 'تريتينوين', 'tretinoin', 'أكريتين', 'acretin', 'إيزوتريتينوين', 'isotretinoin', 'روأكيوتان', 'roaccutane', 'تعرق', 'حروق', '\\bburn', 'جروح', 'wound', 'ندبات', 'scar', 'مينوكسيديل', 'minoxidil', 'herpes', 'زوستر', 'حلأ', 'dermofix', 'ديرموفيكس', 'فاست\\s*كير', 'fast\\s*care'),
  R('مسكنات وخوافض حرارة', 'باراسيتامول', 'paracetamol', 'أسيتامينوفين', 'acetaminophen', 'بانادول', 'panadol', 'بارامول', 'paramol', 'سيتامول', 'cetamol', 'أدول', '\\badol\\b', 'كتافلام', 'cataflam', 'ديكلوفيناك', 'diclofenac', 'إيبوبروفين', 'ibuprofen', 'بروفين', 'brufen', 'أسبرين', 'aspirin', 'نوفالجين', 'novalgin', 'ميتاميزول', 'metamizole', 'كيتورولاك', 'ketorolac', 'نابروكسين', 'naproxen', 'إيتوريكوكسيب', 'etoricoxib', 'سيليكوكسيب', 'celecoxib', 'ترامادول', 'tramadol', 'كودايين', 'codeine', 'مسكن', 'analgesic', 'خافض\\s*حرارة', 'صداع', 'headache', '\\bألم\\b', '\\bالم\\b', '\\bpain', 'مغص', 'فولتارين', 'voltaren', 'موبي\\s*-?\\s*ك', '\\bmobic', 'زيبور', 'zypor'),
  R('مضادات حيوية', 'أموكسيسيلين', 'amoxicillin', 'أوجمنتين', 'augmentin', 'كلافولانيك', 'clavulanic', 'أمبيسيلين', 'ampicillin', 'أزيثرومايسين', 'azithromycin', 'زيثروماكس', 'zithromax', 'كلاريثرومايسين', 'clarithromycin', 'كلاسيد', 'klacid', 'سيفالكسين', 'cephalexin', 'سيفادروكسيل', 'cefadroxil', 'سيفترياكسون', 'ceftriaxone', 'سيفوتاكسيم', 'cefotaxime', 'سيفيكسيم', 'cefixime', 'سيفيبروم', 'cefepime', 'سيفازولين', 'cefazolin', 'سيفالوسبورين', 'cephalosporin', 'دوكسيسيكلين', 'doxycycline', 'تيتراسيكلين', 'tetracycline', 'ميوسين', 'mucine', 'فيبراميسين', 'vibramycin', 'ليفوفلوكساسين', 'levofloxacin', 'سيبروفلوكساسين', 'ciprofloxacin', 'أوفلوكساسين', 'ofloxacin', 'ميترونيدازول', 'metronidazole', 'فلاجيل', 'flagyl', 'كليندامايسين', 'clindamycin', 'دالاسين', 'dalacin', 'جنتاميسين', 'gentamicin', 'فوسفوميسين', 'fosfomycin', 'مونورول', 'monuril', 'نيتروفورانتوين', 'nitrofurantoin', 'كوتريموكسازول', 'trimoxazole', 'سلفاميثوكسازول', 'sulfamethoxazole', 'ريفامبيسين', 'rifampicin', 'إيزونيازيد', 'isoniazid', 'لينيزوليد', 'linezolid', 'فانكومايسين', 'vancomycin', 'إيميبينيم', 'imipenem', 'ميروبينيم', 'meropenem', 'أموكسيكلاف', 'amoxiclav', 'هيبيوتيك', 'hibiotic', 'بنسلين', 'penicillin', 'زيناسيف', 'zinnat', 'سيفوروكسيم', 'cefuroxime', 'زوسين', 'zosin', 'هاي\\s*بيوتك', 'hay\\s*biotic'),
];

const norm = (s) => String(s || '').replace(/\u0640/g, '').replace(/\s+/g, ' ').trim();

function splitCategory(cat) {
  const c = norm(cat);
  if (!c) return { parent: null, sub: null };
  const i = c.indexOf(SEP);
  if (i === -1) return { parent: c, sub: null };
  return { parent: c.slice(0, i).trim(), sub: c.slice(i + SEP.length).trim() || null };
}

function matchFirst(rules, text) {
  for (const r of rules) if (r.re.test(text)) return r.sub;
  return null;
}

/**
 * Resolve the sub-category of one product.
 * @returns {{parent:string|null, sub:string|null, matched:'existing'|'rule'|'fallback'|null}}
 */
function classify(product) {
  const { parent, sub } = splitCategory(product.category);
  if (!parent) return { parent: null, sub: null, matched: null };
  if (sub) return { parent, sub, matched: 'existing' };
  const text = norm(`${product.name || ''} ${product.brand || ''}`);
  if (parent === 'الأدوية والعلاجات') {
    const s = matchFirst(DRUG_RULES, text);
    return { parent, sub: s || OTHER, matched: s ? 'rule' : 'fallback' };
  }
  const rules = RULES[parent];
  if (!rules) return { parent, sub: null, matched: null };
  const s = matchFirst(rules, text);
  return { parent, sub: s || OTHER, matched: s ? 'rule' : 'fallback' };
}

/** The category value stored on the product, with its sub-category. */
function categoryWithSub(product) {
  const { parent, sub } = classify(product);
  if (!parent || !sub) return product.category;
  return `${parent}${SEP}${sub}`;
}



// ── API view helpers ────────────────────────────────────────────
// Small memo so a catalogue page does not re-run the rules per request.
const cache = new Map();
const CACHE_MAX = 40000;

function resolve(product) {
  const key = `${product.id || ''}|${product.category || ''}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const result = classify(product);
  if (cache.size >= CACHE_MAX) cache.clear();
  cache.set(key, result);
  return result;
}

function decorate(product) {
  if (!product || typeof product !== 'object') return product;
  const { parent, sub } = resolve(product);
  if (!parent) return { ...product, parentCategory: null, subcategory: null, categoryPath: null };
  return {
    ...product,
    parentCategory: parent,
    subcategory: sub || null,
    categoryPath: sub ? `${parent}${SEP}${sub}` : parent,
  };
}

function decorateAll(rows) {
  return Array.isArray(rows) ? rows.map(decorate) : rows;
}

/** Main category -> sub-categories with product counts, for the storefront. */
function buildTree(products) {
  const parents = new Map();
  const addPic = (list, pic) => {
    if (pic && list.length < 4 && !list.includes(pic)) list.push(pic);
  };
  for (const p of products) {
    const { parent, sub } = resolve(p);
    if (!parent) continue;
    // صورة حقيقية من القسم تتحط في البلاطة (٢×٢)
    const pic = p.imageThumbnailUrl || p.imageUrl || null;
    let node = parents.get(parent);
    if (!node) {
      node = { name: parent, count: 0, pics: [], children: new Map() };
      parents.set(parent, node);
    }
    node.count += 1;
    addPic(node.pics, pic);
    if (sub) {
      let child = node.children.get(sub);
      if (!child) {
        child = { count: 0, pics: [] };
        node.children.set(sub, child);
      }
      child.count += 1;
      addPic(child.pics, pic);
    }
  }
  return [...parents.entries()]
    .map(([name, node]) => ({
      name,
      count: node.count,
      pics: node.pics,
      children: [...node.children.entries()]
        .map(([childName, child]) => ({
          name: childName,
          label: LABELS[childName] || childName,
          count: child.count,
          pics: child.pics,
          path: `${name}${SEP}${childName}`,
        }))
        .sort((a, b) => b.count - a.count),
    }))
    .sort((a, b) => b.count - a.count);
}

module.exports = {
  TAXONOMY, LABELS, DRUG_SUBS, SEP, OTHER,
  splitCategory, classify, categoryWithSub,
  decorate, decorateAll, buildTree,
};
