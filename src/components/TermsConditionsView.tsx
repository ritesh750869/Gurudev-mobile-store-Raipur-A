import React, { useEffect } from 'react';
import { Phone as PhoneIcon, ScrollText, Store } from 'lucide-react';

const TERMS_ITEMS = [
  'मोबाइल बुकिंग सही जानकारी के साथ करें।',
  'बुकिंग कन्फर्म होना जरूरी है।',
  'Out of Stock होने पर बुकिंग रद्द हो सकती है।',
  'ग्राहक को फोन दुकान पर आकर लेना होगा।',
  'भुगतान दुकान पर ही किया जाएगा।',
  'गलत जानकारी के लिए ग्राहक स्वयं जिम्मेदार होगा।',
];

export const TermsConditionsView: React.FC = () => {
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  return (
    <section
      aria-labelledby="terms-conditions-heading"
      className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12 space-y-6"
    >
      {/* Top Header Card matching store aesthetic */}
      <div className="bg-gradient-to-br from-[#081F5C] to-[#1342A8] rounded-3xl p-6 sm:p-10 text-white shadow-sm">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-xs font-semibold text-blue-100 mb-3">
          <ScrollText className="w-4 h-4 text-blue-200" aria-hidden="true" />
          <span>Store Reservation Policy</span>
        </div>
        <h1
          id="terms-conditions-heading"
          className="font-display text-2xl sm:text-3xl font-extrabold leading-tight"
        >
          Terms &amp; Conditions – Gurudev Mobile Store
        </h1>
        <p className="text-blue-100 mt-3 text-sm sm:text-base leading-relaxed">
          Gurudev Mobile Store से मोबाइल बुकिंग करने से पहले कृपया निम्नलिखित नियम एवं शर्तें ध्यानपूर्वक पढ़ें।
        </p>
      </div>

      {/* Terms List Card */}
      <div className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-10 space-y-6 text-slate-700 shadow-2xs">
        <ol className="space-y-4">
          {TERMS_ITEMS.map((item, idx) => (
            <li
              key={item}
              className="flex items-start gap-3.5 rounded-2xl bg-slate-50/80 border border-slate-200/80 p-4 sm:p-5"
            >
              <span className="w-7 h-7 rounded-full bg-blue-600 text-white text-xs sm:text-sm font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                {idx + 1}
              </span>
              <span className="text-sm sm:text-base font-medium text-slate-800 leading-relaxed">
                {item}
              </span>
            </li>
          ))}
        </ol>

        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-2.5 text-sm sm:text-base">
          <div className="flex items-center gap-2.5 text-slate-800">
            <Store className="w-4 h-4 text-blue-600 shrink-0" aria-hidden="true" />
            <span>
              <strong className="font-semibold text-slate-900">Store Name:</strong>{' '}
              Gurudev Mobile Store
            </span>
          </div>
          <div className="flex items-center gap-2.5 text-slate-800">
            <PhoneIcon className="w-4 h-4 text-blue-600 shrink-0" aria-hidden="true" />
            <span>
              <strong className="font-semibold text-slate-900">Helpline:</strong>{' '}
              <a
                href="tel:+917987786097"
                className="font-mono tabular-nums text-blue-700 hover:underline"
              >
                79877 86097
              </a>
            </span>
          </div>
        </div>
      </div>
    </section>
  );
};
