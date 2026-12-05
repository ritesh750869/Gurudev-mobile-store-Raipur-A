import React, { useEffect } from 'react';
import { Phone as PhoneIcon, ShieldCheck, Store } from 'lucide-react';

interface PrivacyPolicyViewProps {
  embedded?: boolean;
}

export const PrivacyPolicyView: React.FC<PrivacyPolicyViewProps> = ({
  embedded = false,
}) => {
  useEffect(() => {
    if (!embedded) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [embedded]);

  return (
    <section
      aria-labelledby="privacy-policy-heading"
      className={
        embedded
          ? 'px-4 sm:px-6 py-5 sm:py-6 space-y-5'
          : 'max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12 space-y-6'
      }
    >
      {/* Top Header Card matching store aesthetic */}
      <div className="bg-gradient-to-br from-[#081F5C] to-[#1342A8] rounded-3xl p-6 sm:p-10 text-white shadow-sm">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-xs font-semibold text-blue-100 mb-3">
          <ShieldCheck className="w-4 h-4 text-blue-200" aria-hidden="true" />
          <span>Last Updated: 1 December 2026</span>
        </div>
        <h1
          id="privacy-policy-heading"
          className="font-display text-2xl sm:text-3xl font-extrabold leading-tight"
        >
          Privacy Policy – Gurudev Mobile Store
        </h1>
        <p className="text-blue-100 mt-3 text-sm sm:text-base leading-relaxed">
          Gurudev Mobile Store में आपका स्वागत है। हम अपने ग्राहकों की व्यक्तिगत जानकारी और गोपनीयता का सम्मान करते हैं।
        </p>
      </div>

      {/* Policy Sections */}
      <div className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-10 space-y-7 text-slate-700 shadow-2xs">
        <div className="space-y-2.5">
          <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900">
            1. कौन-सा डेटा इकट्ठा किया जाता है?
          </h2>
          <p className="text-sm sm:text-base leading-relaxed">
            हम वेबसाइट पर निम्न जानकारी ले सकते हैं:
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-sm sm:text-base text-slate-700">
            <li>ग्राहक का नाम</li>
            <li>Gmail ID और ईमेल एड्रेस</li>
            <li>मोबाइल नंबर</li>
            <li>बुकिंग से जुड़ी जानकारी</li>
            <li>चुने गए मोबाइल का नाम, RAM, Storage और कीमत</li>
          </ul>
        </div>

        <hr className="border-slate-100" />

        <div className="space-y-2.5">
          <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900">
            2. जानकारी क्यों इकट्ठा की जाती है?
          </h2>
          <ul className="list-disc pl-5 space-y-1.5 text-sm sm:text-base text-slate-700">
            <li>ग्राहक की पहचान और Login के लिए।</li>
            <li>मोबाइल बुकिंग रिक्वेस्ट प्राप्त करने के लिए।</li>
            <li>बुकिंग का स्टेटस बताने के लिए।</li>
            <li>ग्राहक से जरूरी संपर्क करने के लिए।</li>
            <li>वेबसाइट की सेवाओं को बेहतर बनाने के लिए।</li>
          </ul>
        </div>

        <hr className="border-slate-100" />

        <div className="space-y-2">
          <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900">
            3. आपका डेटा कितना सुरक्षित रहेगा?
          </h2>
          <p className="text-sm sm:text-base leading-relaxed">
            हम ग्राहकों की जानकारी को सुरक्षित रखने के लिए उचित सुरक्षा उपाय अपनाते हैं। बिना अनुमति किसी अनजान व्यक्ति को आपकी निजी जानकारी उपलब्ध कराने का उद्देश्य नहीं है।
          </p>
        </div>

        <hr className="border-slate-100" />

        <div className="space-y-2">
          <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900">
            4. डेटा किसके साथ शेयर किया जाता है?
          </h2>
          <p className="text-sm sm:text-base leading-relaxed">
            हम ग्राहकों की व्यक्तिगत जानकारी बेचते नहीं हैं। वेबसाइट चलाने, Login और जरूरी सेवाएं प्रदान करने वाले तकनीकी सेवा प्रदाताओं के साथ आवश्यक जानकारी प्रोसेस हो सकती है।
          </p>
        </div>

        <hr className="border-slate-100" />

        <div className="space-y-2">
          <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900">
            5. डेटा कितने दिन रखा जाएगा?
          </h2>
          <p className="text-sm sm:text-base leading-relaxed">
            आपकी जानकारी बुकिंग, अकाउंट और जरूरी सेवाओं के लिए आवश्यक रहने तक रखी जा सकती है। जरूरत समाप्त होने पर लागू नियमों के अनुसार उसे हटाया जा सकता है।
          </p>
        </div>

        <hr className="border-slate-100" />

        <div className="space-y-2">
          <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900">
            6. Online Payment Policy
          </h2>
          <p className="text-sm sm:text-base leading-relaxed">
            Gurudev Mobile Store वेबसाइट पर कोई Online Payment नहीं लिया जाता। ग्राहक मोबाइल बुक करने के बाद दुकान पर आकर अपना मोबाइल प्राप्त कर सकते हैं।
          </p>
        </div>

        <hr className="border-slate-100" />

        <div className="space-y-2">
          <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900">
            7. ग्राहक की गोपनीयता
          </h2>
          <p className="text-sm sm:text-base leading-relaxed">
            हम ग्राहकों की निजी जानकारी की गोपनीयता बनाए रखने का प्रयास करते हैं। ग्राहक अपनी जानकारी से संबंधित सहायता के लिए हमसे संपर्क कर सकते हैं।
          </p>
        </div>

        <hr className="border-slate-100" />

        <div className="space-y-3">
          <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900">
            8. Contact Us
          </h2>
          <p className="text-sm sm:text-base leading-relaxed">
            Privacy Policy या डेटा से संबंधित किसी भी सवाल के लिए संपर्क करें:
          </p>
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

        <div className="rounded-2xl bg-blue-50/80 border border-blue-200/80 p-4 sm:p-5 text-sm sm:text-base font-medium text-blue-950">
          हमारी वेबसाइट का उपयोग करने का मतलब है कि आपने इस Privacy Policy को पढ़ लिया है और समझ लिया है।
        </div>
      </div>
    </section>
  );
};
