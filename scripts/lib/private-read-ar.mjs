// PRIVATE READ, the Arabic twin (2026-12-16): the sentences of the row, each whole, as the dictionary keys them.
// Used by overlay.mjs for the preview build; at go-live the same entries go into dashboard/i18n/ar.json (v + 1).
export const AR = {
  'Private read': 'قراءة خاصة',
  'Send this page’s reads through the Nym mixnet, so the RPC nodes see a mixnet exit and not your address. Connecting takes up to two and a half minutes and a scan two to three minutes. Left out while it is on: the quick first card.':
    'أرسل قراءات هذه الصفحة عبر شبكة Nym mixnet، فترى عُقد RPC مخرجًا من الشبكة لا عنوانك. الاتصال يستغرق حتى دقيقتين ونصف والفحص دقيقتين إلى ثلاث دقائق. يُترك أثناء التشغيل: البطاقة السريعة الأولى.',
  'Off: reads go directly, as always.': 'متوقف: القراءات تذهب مباشرة كالمعتاد.',
  'Connecting to the mixnet. Reads wait until the route is proven.': 'جارٍ الاتصال بشبكة mixnet. القراءات تنتظر حتى يثبت المسار.',
  'Not private: the tunnel did not come up. Nothing was sent directly. Switch off to read directly.': 'غير خاص: لم يكتمل النفق. لم يُرسل شيء مباشرة. أوقف المفتاح للقراءة مباشرة.',
  'Not private: no exit of the mixnet answered in time. Nothing was sent directly. Switch off to read directly.': 'غير خاص: لم يُجب أي مخرج من شبكة mixnet في الوقت المحدد. لم يُرسل شيء مباشرة. أوقف المفتاح للقراءة مباشرة.',
  'Not private: the mixnet reports it cannot route right now. Nothing was sent directly. Switch off to read directly.': 'غير خاص: شبكة mixnet تفيد بأنها لا تستطيع التوجيه الآن. لم يُرسل شيء مباشرة. أوقف المفتاح للقراءة مباشرة.',
  'Still connecting: the tunnel is taking longer than usual. Reads wait until the route is proven.': 'ما زال الاتصال جاريًا: النفق يستغرق وقتًا أطول من المعتاد. القراءات تنتظر حتى يثبت المسار.',
  'The tunnel stopped answering. Connecting another one; reads wait until its route is proven.': 'توقف النفق عن الاستجابة. جارٍ الاتصال بنفق آخر؛ القراءات تنتظر حتى يثبت مساره.',
  'On. The far side sees a mixnet exit, not you.': 'يعمل. الطرف الآخر يرى مخرج الشبكة، لا أنت.',
  'Exit': 'المخرج',
  'Reads': 'القراءات',
  'Each': 'لكل قراءة',
  'What went where': 'ما الذي ذهب إلى أين',
  'mixnet': 'mixnet',
  'No read yet: scan a token.': 'لا قراءة بعد: افحص توكنًا.',
  'Direct, on purpose: this site’s own files and one echo request that proves the exit address differs from yours.': 'مباشرة عن قصد: ملفات هذا الموقع نفسه وطلب صدى واحد يثبت أن عنوان المخرج يختلف عن عنوانك.',
  'Try again': 'حاول مرة أخرى',
  'Tunnels': 'الأنفاق',
  // the daily report block (2026-12-17)
  'Measured every day': 'يُقاس كل يوم',
  'No run has been measured yet.': 'لم يُقَس أي تشغيل بعد.',
  'The last run found no route through the mixnet. The page said so and sent nothing directly.': 'آخر تشغيل لم يجد مسارًا عبر شبكة mixnet. ذكرت الصفحة ذلك ولم ترسل شيئًا مباشرة.',
  'The last run connected, but one of its checks did not pass.': 'آخر تشغيل اتصل، لكن أحد فحوصه لم ينجح.',
  'One whole scan of this page through the mixnet, watched from outside the page:': 'فحص كامل واحد لهذه الصفحة عبر شبكة mixnet، مراقَب من خارج الصفحة:',
  'Connected in': 'اتصل خلال',
  'The scan, through the mixnet': 'الفحص عبر شبكة mixnet',
  'The same scan, direct': 'الفحص نفسه، مباشرة',
  'Reads through the mixnet': 'القراءات عبر شبكة mixnet',
  'Requests that left directly to a node or an API': 'طلبات خرجت مباشرة إلى عقدة أو واجهة API',
  'A direct request tried on purpose: stopped by the page': 'طلب مباشر جُرِّب عمدًا: أوقفته الصفحة',
  'A request sent around the guard on purpose: seen by the detector': 'طلب أُرسل عمدًا متجاوزًا الحارس: رصده الكاشف',
  'The same reads on BNB Chain’s own node at the same block: the same answer': 'القراءات نفسها على عقدة BNB Chain نفسها عند الكتلة نفسها: الإجابة نفسها',
  'Host': 'الخادم',
  'Direct': 'مباشر',
  'Days on which every check passed:': 'الأيام التي نجح فيها كل فحص:',
  'The figures as data': 'الأرقام كبيانات',
};
// THE SECOND WITNESS (2026-12-19): the line under a scan's result (dashboard/scanner.js, SECOND). "Reads" is above.
export const AR_SECOND = {
  'Read twice: BNB Chain’s own node and the node that carried this scan gave the same answers at the same block.':
    'قُرئ مرتين: عقدة BNB Chain نفسها والعقدة التي حملت هذا الفحص أعطتا الإجابات نفسها عند الكتلة نفسها.',
  'Two nodes disagree: BNB Chain’s own node and the node that carried this scan answered differently at the same block. Scan again before you rely on these figures.':
    'عقدتان تختلفان: عقدة BNB Chain نفسها والعقدة التي حملت هذا الفحص أجابتا بشكل مختلف عند الكتلة نفسها. افحص مرة أخرى قبل أن تعتمد على هذه الأرقام.',
  'No second witness this time: BNB Chain’s own node or the scan’s node did not answer at the same block.':
    'لا شاهد ثانٍ هذه المرة: عقدة BNB Chain نفسها أو عقدة الفحص لم تُجب عند الكتلة نفسها.',
  'the token’s supply': 'معروض التوكن',
  'this pool': 'هذا المجمع',
  'the pool that prices BNB': 'المجمع الذي يسعّر BNB',
  'Block': 'الكتلة',
};
