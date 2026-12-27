import { useState } from 'react';
import {
  ArrowRight,
  Check,
  Lock,
  MonitorPlay,
  Shield,
  Unlock,
} from 'lucide-react';
import { formatBdt, IMAGES, PAYMENT_NUMBER, PLANS } from '../lib/constants';
import type { MembershipDoc, PlanId } from '../types';

interface LandingViewProps {
  hasAccess: boolean;
  isAdmin: boolean;
  membership: MembershipDoc | null;
  pendingPaymentCount: number;
  onSelectPlan: (planId: PlanId) => void;
  onOpenStudio: () => void;
  onOpenAdmin: () => void;
}

function ThumbnailImage({
  src,
  alt,
  className = '',
}: {
  src: string;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#1A1E26] to-[#0E1117] text-neutral-500 ${className}`}
      >
        <MonitorPlay className="w-10 h-10 mb-2 opacity-60" />
        <span className="text-xs px-4 text-center">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
}

export function LandingView({
  hasAccess,
  isAdmin,
  membership,
  pendingPaymentCount,
  onSelectPlan,
  onOpenStudio,
  onOpenAdmin,
}: LandingViewProps) {
  return (
    <div className="space-y-20 pb-20">
      {/* Hero Split Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 lg:pt-14">
        <div className="grid lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          <div className="lg:col-span-5 flex flex-col justify-between space-y-8">
            <div className="space-y-5">
              <p className="text-xs font-medium text-neutral-400 tracking-wide">
                YouTube ওয়াচ টাইম স্টুডিও · VPN রিকোয়ার্ড · bKash / Nagad
              </p>
              <h1
                className="font-display font-bold text-white tracking-tight leading-[1.12]"
                style={{
                  fontSize: 'clamp(2.25rem, 4vw, 3.5rem)',
                  textWrap: 'balance',
                }}
              >
                মেম্বারশিপ কিনুন, মাল্টি-স্ক্রিনে ওয়াচ টাইম বাড়ান
              </h1>
              <p className="text-base text-neutral-300 leading-relaxed max-w-xl">
                একটি ১৫+ মিনিটের YouTube ভিডিও লিংক দিন এবং একসাথে ১০ বা ২০টি
                স্ক্রিনে স্মুথলি প্লে করুন। ব্যবহারের আগে অবশ্যই VPN কানেক্ট করে
                নিন। শুরুতে স্টুডিও লক থাকবে—bKash বা Nagad পেমেন্ট অ্যাপ্রুভ হলেই
                সরাসরি আনলক হয়ে যাবে।
              </p>
            </div>

            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                {hasAccess ? (
                  <button
                    type="button"
                    onClick={onOpenStudio}
                    className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Unlock className="w-4 h-4" />
                    <span>মাল্টি-স্ক্রিন স্টুডিও খুলুন</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onSelectPlan('1_year')}
                    className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Lock className="w-4 h-4" />
                    <span>মেম্বারশিপ আনলক করুন</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}

              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-400">
                <span>
                  bKash / Nagad Personal:{' '}
                  <span className="font-mono text-neutral-200 tabular-nums">{PAYMENT_NUMBER}</span>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {hasAccess
                    ? membership?.planId === 'lifetime'
                      ? 'স্ট্যাটাস: লাইফটাইম আনলকড'
                      : 'স্ট্যাটাস: স্টুডিও আনলকড'
                    : pendingPaymentCount > 0
                      ? 'স্ট্যাটাস: আপনার পেমেন্ট অ্যাপ্রুভালের অপেক্ষায়'
                      : 'স্ট্যাটাস: মেম্বারশিপ লকড'}
                </span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 relative rounded-xl overflow-hidden border border-white/10 bg-[#13161C] min-h-[300px] lg:min-h-[420px]">
            <ThumbnailImage
              src={IMAGES.heroStudio}
              alt="Multi-screen YouTube creator studio desk"
              className="w-full h-full lg:absolute lg:inset-0"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent"
            />
            <div className="absolute bottom-0 left-0 right-0 p-6 sm:p-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-medium text-neutral-300">
                  ১০ স্ক্রিন / ২০ স্ক্রিন সিঙ্ক্রোনাইজড গ্রিড
                </p>
                <p className="font-display text-xl sm:text-2xl font-bold text-white leading-snug">
                  ১৫+ মিনিট ভিডিও · এক ক্লিকে মাল্টি-প্লেব্যাক
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-200 shrink-0">
                {hasAccess ? (
                  <>
                    <Unlock className="w-3.5 h-3.5 text-emerald-400" />
                    <span>আনলকড</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-3.5 h-3.5 text-amber-400" />
                    <span>মেম্বারশিপ লকড</span>
                  </>
                )}
              </span>
            </div>
          </div>
        </div>

        {/* Full-width 4-column studio summary strip below hero */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-px mt-10 bg-white/10 border border-white/10 rounded-xl overflow-hidden">
          <div className="bg-[#13161C] px-6 py-5 space-y-1">
            <p className="text-xs text-neutral-400">৬ মাস প্যাকেজ</p>
            <p className="font-mono text-2xl font-semibold text-white tabular-nums">৳2,250</p>
          </div>
          <div className="bg-[#13161C] px-6 py-5 space-y-1">
            <p className="text-xs text-neutral-400">১ বছর প্যাকেজ</p>
            <p className="font-mono text-2xl font-semibold text-white tabular-nums">৳3,900</p>
          </div>
          <div className="bg-[#13161C] px-6 py-5 space-y-1">
            <p className="text-xs text-neutral-400">লাইফটাইম আনলক</p>
            <p className="font-mono text-2xl font-semibold text-white tabular-nums">৳6,500</p>
          </div>
          <div className="bg-[#13161C] px-6 py-5 space-y-1">
            <p className="text-xs text-neutral-400">সর্বোচ্চ প্লেব্যাক গ্রিড</p>
            <p className="font-mono text-2xl font-semibold text-white tabular-nums">10 / 20</p>
          </div>
        </div>
      </section>

      {/* Thumbnail Showcase & How It Works */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-5">
          <div className="space-y-1.5">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
              কিভাবে কাজ করে
            </h2>
            <p className="text-sm text-neutral-400">
              তিনটি সহজ ধাপে VPN কানেক্ট করে আপনার ১৫+ মিনিটের ভিডিও চালু করুন।
            </p>
          </div>
          <p className="text-xs text-neutral-400 font-mono tabular-nums">01 / 02 / 03</p>
        </div>

        <div className="grid md:grid-cols-3 gap-6">
          <article className="bg-[#13161C] border border-white/10 rounded-xl overflow-hidden flex flex-col">
            <div className="relative aspect-[16/9] bg-[#1A1E26]">
              <ThumbnailImage
                src={IMAGES.vpnHardware}
                alt="Connect VPN before opening multi-screen player"
                className="w-full h-full"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent"
              />
              <span className="absolute bottom-3 left-4 font-mono text-xs text-neutral-200 tabular-nums">
                01. VPN সেটআপ
              </span>
            </div>
            <div className="p-6 space-y-2 flex-1">
              <h3 className="font-display text-lg font-semibold text-white">
                আগে VPN কানেক্ট করুন
              </h3>
              <p className="text-sm text-neutral-400 leading-relaxed">
                মাল্টি-স্ক্রিন ভিডিও চালানোর আগে US, UK, Singapore বা Germany
                সার্ভারে একটি স্থিতিশীল VPN চালু রাখুন। স্টুডিওতে প্রবেশের পর VPN
                চেকলিস্ট কনফার্ম করতে হবে।
              </p>
            </div>
          </article>

          <article className="bg-[#13161C] border border-white/10 rounded-xl overflow-hidden flex flex-col">
            <div className="relative aspect-[16/9] bg-[#1A1E26]">
              <ThumbnailImage
                src={IMAGES.creatorDesk}
                alt="Creator workstation for bKash Nagad membership"
                className="w-full h-full"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent"
              />
              <span className="absolute bottom-3 left-4 font-mono text-xs text-neutral-200 tabular-nums">
                02. মেম্বারশিপ ও অ্যাপ্রুভাল
              </span>
            </div>
            <div className="p-6 space-y-2 flex-1">
              <h3 className="font-display text-lg font-semibold text-white">
                bKash / Nagad Send Money
              </h3>
              <p className="text-sm text-neutral-400 leading-relaxed">
                <span className="font-mono text-neutral-200 tabular-nums">{PAYMENT_NUMBER}</span>{' '}
                নম্বরে Send Money করে Transaction ID সাবমিট দিন। অ্যাডমিন যাচাই করে
                Approve করলেই সাথে সাথে আপনার অ্যাকাউন্ট আনলক হয়ে যাবে।
              </p>
            </div>
          </article>

          <article className="bg-[#13161C] border border-white/10 rounded-xl overflow-hidden flex flex-col">
            <div className="relative aspect-[16/9] bg-[#1A1E26]">
              <ThumbnailImage
                src={IMAGES.multiWall}
                alt="Synchronized wall of 10 or 20 video screens"
                className="w-full h-full"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent"
              />
              <span className="absolute bottom-3 left-4 font-mono text-xs text-neutral-200 tabular-nums">
                03. ১০ / ২০ স্ক্রিন প্লেব্যাক
              </span>
            </div>
            <div className="p-6 space-y-2 flex-1">
              <h3 className="font-display text-lg font-semibold text-white">
                লিংক দিন ও স্ক্রিন বাছাই করুন
              </h3>
              <p className="text-sm text-neutral-400 leading-relaxed">
                ১৫ মিনিট বা তার বড় YouTube ভিডিও লিংক সাবমিট করুন। এরপর ১০টি বা
                ২০টি স্ক্রিন অপশন সিলেক্ট করলেই সেই ভিডিও সব স্ক্রিনে একসাথে প্লে
                হবে।
              </p>
            </div>
          </article>
        </div>
      </section>

      {/* Pricing Section */}
      <section id="plans" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="space-y-2 border-b border-white/10 pb-5">
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            মেম্বারশিপ প্ল্যানসমূহ
          </h2>
          <p className="text-sm text-neutral-400">
            পেমেন্ট নম্বর: <span className="font-mono text-neutral-200 tabular-nums">{PAYMENT_NUMBER}</span> (bKash / Nagad Personal — Send Money)
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-6 items-stretch">
          {PLANS.map((plan) => (
            <div
              key={plan.id}
              className={`flex flex-col rounded-xl p-6 sm:p-7 border transition-colors ${
                plan.recommended
                  ? 'bg-[#181C24] border-rose-500/60'
                  : 'bg-[#13161C] border-white/10 hover:border-white/20'
              }`}
            >
              <div className="space-y-2 pb-6 border-b border-white/10">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-neutral-400">{plan.audience}</span>
                  {plan.recommended && (
                    <span className="text-xs font-semibold text-rose-400 whitespace-nowrap">
                      সেরা ভ্যালু
                    </span>
                  )}
                </div>
                <h3 className="font-display text-xl font-bold text-white">{plan.nameBn}</h3>
                <div className="flex items-baseline gap-2 pt-2">
                  <span className="font-mono text-4xl font-bold text-white tabular-nums">
                    {formatBdt(plan.priceBdt)}
                  </span>
                  <span className="text-xs text-neutral-400">/ {plan.durationLabelBn}</span>
                </div>
              </div>

              <ul className="py-6 space-y-3 flex-1">
                {plan.features.map((feat) => (
                  <li key={feat} className="flex items-start gap-2.5 text-sm text-neutral-300">
                    <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>

              <button
                type="button"
                onClick={() => onSelectPlan(plan.id)}
                className={`w-full py-3 px-4 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  plan.recommended
                    ? 'bg-rose-600 hover:bg-rose-500 text-white'
                    : 'bg-[#1E232E] hover:bg-[#282F3D] text-white border border-white/10'
                }`}
              >
                {plan.nameEn} নিন · {formatBdt(plan.priceBdt)}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Locked Studio Notice Banner */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-[#13161C] border border-white/10 rounded-xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex items-start gap-4 max-w-2xl">
            <div className="w-10 h-10 rounded-lg bg-[#1E232E] border border-white/10 flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5 text-rose-400" />
            </div>
            <div className="space-y-1">
              <h3 className="font-display text-lg font-semibold text-white">
                সুরক্ষিত ও অ্যাডমিন-যাচাইকৃত মেম্বারশিপ
              </h3>
              <p className="text-sm text-neutral-400 leading-relaxed">
                সবার জন্য মেইন মাল্টি-স্ক্রিন স্টুডিও শুরুতে লক থাকে। আপনি bKash বা Nagad-এ
                পেমেন্ট করে Transaction ID জমা দেওয়ার পর অ্যাডমিন অ্যাপ্রুভ করলে পেজ রিলোড
                না করেই সরাসরি মূল ইন্টারফেস খুলে যাবে।
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={hasAccess ? onOpenStudio : () => onSelectPlan('6_months')}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[#1E232E] hover:bg-[#282F3D] border border-white/10 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>{hasAccess ? 'স্টুডিওতে প্রবেশ করুন' : 'পেমেন্ট সাবমিট করুন'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </section>
    </div>
  );
}
