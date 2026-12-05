import React from 'react';
import {
  Award,
  Clock,
  MapPin,
  Navigation,
  Phone as PhoneIcon,
  ShieldCheck,
} from 'lucide-react';
import {
  STORE_LOCATION,
  buildStoreGoogleMapsDirectionsUrl,
} from '../data/storeLocation';

export const AboutView: React.FC<{ onBrowsePhones: () => void }> = ({
  onBrowsePhones,
}) => {
  return (
    <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
      <div className="bg-gradient-to-br from-[#081F5C] to-[#1342A8] rounded-3xl p-8 sm:p-12 text-white">
        <p className="text-xs font-semibold text-blue-200 mb-2">
          About Gurudev Mobile Store
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-extrabold max-w-2xl leading-tight">
          Trusted Flagship Smartphone Reservations Without Online Payment Hassles
        </h1>
        <p className="text-blue-100 mt-4 max-w-2xl text-base leading-relaxed">
          Gurudev Mobile Store lets you inspect authentic device specifications, verify real-time stock availability, and reserve your smartphone for your preferred pickup date and time—paying directly at the store counter after inspecting your sealed box.
        </p>
        <button
          type="button"
          onClick={onBrowsePhones}
          className="mt-6 px-6 py-3 rounded-full bg-white text-blue-700 hover:bg-blue-50 text-sm font-bold transition-colors"
        >
          Explore Available Phones
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-2">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <h2 className="font-display font-bold text-lg text-slate-900">
            100% Sealed & Genuine
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Every smartphone comes with official manufacturer warranty and GST invoice when you pick up your booking in store.
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-2">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
            <Clock className="w-5 h-5" />
          </div>
          <h2 className="font-display font-bold text-lg text-slate-900">
            Zero Prepayment Required
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Reserve any available model online in seconds with just your name, mobile number, and pickup slot.
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-2">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
            <Award className="w-5 h-5" />
          </div>
          <h2 className="font-display font-bold text-lg text-slate-900">
            Transparent Pricing
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Live stock status and clear pricing ensure the phone you reserve is held specifically for your visit.
          </p>
        </div>
      </div>
    </section>
  );
};

export const ContactView: React.FC = () => {
  const directionsUrl = buildStoreGoogleMapsDirectionsUrl();

  return (
    <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-5 space-y-5">
          <div>
            <h1 className="font-display text-3xl font-bold text-slate-900">
              Contact Our Store
            </h1>
            <p className="text-sm text-slate-600 mt-2">
              Questions about stock availability, model specifications, or an existing reservation? Reach our store desk directly.
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 text-sm">
            <div className="flex items-start gap-3">
              <PhoneIcon className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-semibold text-slate-900">Store Helpline</p>
                <a
                  href="tel:+917987786097"
                  className="font-mono text-blue-600 hover:text-blue-700 hover:underline tabular-nums inline-block mt-0.5"
                >
                  79877 86097
                </a>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 text-sm">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                <MapPin className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h2 className="font-display font-bold text-base text-slate-900">
                  {STORE_LOCATION.name} — Store Location
                </h2>
                <address className="not-italic text-slate-600 leading-relaxed space-y-0.5">
                  {STORE_LOCATION.addressLines.map((line) => (
                    <span key={line} className="block">
                      {line}
                    </span>
                  ))}
                </address>
              </div>
            </div>

            <div className="pt-1">
              <a
                href={directionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-sm transition-colors"
              >
                <Navigation className="w-4 h-4" aria-hidden="true" />
                Get Directions on Google Maps
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
