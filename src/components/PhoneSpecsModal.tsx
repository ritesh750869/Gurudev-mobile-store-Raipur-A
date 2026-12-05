import React, { useEffect } from 'react';
import {
  Battery,
  Camera,
  CheckCircle2,
  Cpu,
  Droplets,
  Fingerprint,
  HardDrive,
  Monitor,
  Palette,
  Radio,
  Smartphone,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import type { Phone } from '../types/store';
import { formatINR } from '../utils/bookingLogic';
import { PhoneStudioImage } from './PhoneStudioImage';

interface PhoneSpecsModalProps {
  phone: Phone | null;
  onClose: () => void;
  onBook: (phone: Phone) => void;
}

export const PhoneSpecsModal: React.FC<PhoneSpecsModalProps> = ({
  phone,
  onClose,
  onBook,
}) => {
  useEffect(() => {
    if (!phone) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [phone, onClose]);

  if (!phone) return null;

  const isAvailable = phone.status === 'Available';

  const specRows = [
    { icon: Monitor, label: 'Display', value: phone.specs.display },
    { icon: Cpu, label: 'Processor', value: phone.specs.processor },
    { icon: HardDrive, label: 'Memory & Storage', value: phone.specs.ramStorage },
    { icon: Camera, label: 'Camera System', value: phone.specs.camera },
    ...(phone.specs.frontCamera?.trim()
      ? [{ icon: Camera, label: 'Front Camera', value: phone.specs.frontCamera.trim() }]
      : []),
    { icon: Battery, label: 'Battery & Charging', value: phone.specs.battery },
    ...(phone.specs.network?.trim()
      ? [{ icon: Radio, label: '5G / Network Support', value: phone.specs.network.trim() }]
      : []),
    { icon: Smartphone, label: 'Operating System', value: phone.specs.os },
    { icon: Palette, label: 'Color Finish', value: phone.specs.color },
    ...(phone.specs.fingerprintSensor?.trim()
      ? [{ icon: Fingerprint, label: 'Fingerprint Sensor', value: phone.specs.fingerprintSensor.trim() }]
      : []),
    ...(phone.specs.waterDustResistance?.trim()
      ? [{ icon: Droplets, label: 'Water & Dust Resistance', value: phone.specs.waterDustResistance.trim() }]
      : []),
    ...(phone.specs.otherFeatures?.trim()
      ? [{ icon: Sparkles, label: 'Other Features', value: phone.specs.otherFeatures.trim() }]
      : []),
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="specs-modal-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-3xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50/70">
          <div>
            <p className="text-xs font-medium text-blue-600">{phone.brand}</p>
            <h2
              id="specs-modal-title"
              className="font-display text-xl font-bold text-slate-900"
            >
              {phone.name} — Full Specifications
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close specifications modal"
            className="w-9 h-9 rounded-full bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-6 grid grid-cols-1 md:grid-cols-12 gap-6">
          {/* Left Preview */}
          <div className="md:col-span-5 flex flex-col justify-between gap-4 bg-slate-50 rounded-2xl p-5 border border-slate-200/80">
            <PhoneStudioImage
              src={phone.imageUrl}
              alt={phone.name}
              containerClassName="aspect-[4/3] rounded-xl p-3"
              iconSizeClass="w-12 h-12"
            />

            <div className="space-y-2 border-t border-slate-200 pt-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
                  {formatINR(phone.price)}
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold ${
                    isAvailable
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-red-50 text-red-700 border border-red-200'
                  }`}
                >
                  {isAvailable ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5" />
                  )}
                  {phone.status}
                </span>
              </div>
              <p className="text-xs text-slate-600">
                Book online for instant store reservation. Zero online payment required.
              </p>
            </div>
          </div>

          {/* Right Specifications List */}
          <div className="md:col-span-7 space-y-3">
            {specRows.map((spec) => {
              const Icon = spec.icon;
              return (
                <div
                  key={spec.label}
                  className="flex items-start gap-3 p-3 rounded-xl bg-slate-50/70 border border-slate-100"
                >
                  <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0 mt-0.5">
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-500">{spec.label}</p>
                    <p className="text-sm font-semibold text-slate-900 break-words">
                      {spec.value}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-200 bg-white flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 text-sm font-semibold transition-colors"
          >
            Close
          </button>
          <button
            type="button"
            disabled={!isAvailable}
            onClick={() => {
              onClose();
              onBook(phone);
            }}
            className={`px-6 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
              isAvailable
                ? 'bg-blue-600 hover:bg-blue-700 text-white shadow-sm'
                : 'bg-slate-200 text-slate-400 cursor-not-allowed'
            }`}
          >
            {isAvailable ? 'Book This Phone' : 'Currently Out of Stock'}
          </button>
        </div>
      </div>
    </div>
  );
};
