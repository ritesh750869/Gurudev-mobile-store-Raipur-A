import React from 'react';
import { ArrowRight } from 'lucide-react';
import type { Phone } from '../types/store';
import { formatINR } from '../utils/bookingLogic';
import { PhoneStudioImage } from './PhoneStudioImage';

interface PhoneCardProps {
  phone: Phone;
  onBook: (phone: Phone) => void;
  onViewSpecs: (phone: Phone) => void;
  priority?: boolean;
}

export const PhoneCard: React.FC<PhoneCardProps> = ({
  phone,
  onBook,
  onViewSpecs,
  priority = false,
}) => {
  const isAvailable = phone.status === 'Available';

  return (
    <article
      data-testid={`phone-card-${phone.id}`}
      className="group bg-white rounded-2xl border border-blue-100/90 shadow-xs hover:shadow-md hover:border-blue-300 hover:-translate-y-0.5 transition-all duration-200 p-4 flex flex-col items-center text-center"
    >
      {/* Uniform Light Grey-Blue Studio Box with Automatic Background Removal */}
      <PhoneStudioImage
        src={phone.imageUrl}
        alt={`${phone.name} studio photo`}
        priority={priority}
        containerClassName="w-full aspect-[4/3] rounded-xl p-2.5 sm:p-3 mb-3"
        imgClassName="group-hover:scale-[1.03] transition-transform duration-200"
      />

      {/* Centered Model Name & Royal Blue INR Price matching reference */}
      <div className="w-full flex-1 flex flex-col justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <h3 className="font-display font-bold text-sm sm:text-base text-slate-900 leading-6 h-6 truncate">
            {phone.name}
          </h3>
          <p className="font-mono font-bold text-lg text-[#0B46C8] leading-7 h-7 tabular-nums">
            {formatINR(phone.price)}
          </p>
          {!isAvailable && (
            <p className="text-[11px] font-semibold text-red-600">
              Currently Out of Stock
            </p>
          )}
        </div>

        {/* Stacked Pill Actions matching photo layout */}
        <div className="w-full space-y-2 pt-0.5">
          <button
            type="button"
            onClick={() => onViewSpecs(phone)}
            className="w-full min-h-[44px] py-2 px-4 rounded-full border border-blue-200 hover:border-blue-500 bg-white hover:bg-blue-50/50 text-slate-800 hover:text-blue-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <span>View Details</span>
            <ArrowRight className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => onBook(phone)}
            disabled={!isAvailable}
            className={`w-full min-h-[44px] py-2.5 px-4 rounded-full text-xs sm:text-sm font-semibold transition-all whitespace-nowrap ${
              isAvailable
                ? 'bg-gradient-to-r from-[#0B5CFF] to-[#0044CC] hover:brightness-105 text-white shadow-xs'
                : 'bg-slate-100 text-slate-500 cursor-not-allowed'
            }`}
          >
            {isAvailable ? 'Book Now' : 'Out of Stock'}
          </button>
        </div>
      </div>
    </article>
  );
};
