import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  AlertCircle,
  Bookmark,
  ExternalLink,
  Globe,
  Lock,
  MonitorPlay,
  Play,
  RefreshCw,
  Repeat,
  Square,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  formatDate,
  MAX_TITLE_LENGTH,
  MAX_URL_LENGTH,
  PLAN_MAP,
  RECOMMENDED_VPN_REGIONS,
  SCREEN_OPTIONS,
} from '../lib/constants';
import { db, handleFirestoreError, isQuotaExceededError, OperationType } from '../lib/firebase';
import {
  buildYouTubeEmbedUrl,
  extractYouTubeVideoId,
  getYouTubeThumbnailUrl,
  getYouTubeWatchUrl,
} from '../lib/youtube';
import type { MembershipDoc, ScreenCount, VideoSessionDoc } from '../types';

interface StudioViewProps {
  user: User | null;
  hasAccess: boolean;
  isAdmin: boolean;
  membership: MembershipDoc | null;
  savedSessions: VideoSessionDoc[];
  onGoToPayment: () => void;
  onSignIn: () => void;
}

function formatTimer(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  return [hrs, mins, secs].map((v) => String(v).padStart(2, '0')).join(':');
}

export function StudioView({
  user,
  hasAccess,
  isAdmin,
  membership,
  savedSessions,
  onGoToPayment,
  onSignIn,
}: StudioViewProps) {
  const [urlInput, setUrlInput] = useState('');
  const [titleInput, setTitleInput] = useState('');
  const [selectedScreens, setSelectedScreens] = useState<ScreenCount>(10);
  const [vpnConfirmed, setVpnConfirmed] = useState(false);
  const [durationConfirmed, setDurationConfirmed] = useState(false);
  const [muteAll, setMuteAll] = useState(true);
  const [loopVideo, setLoopVideo] = useState(true);
  const [staggerLaunch, setStaggerLaunch] = useState(true);

  const [activeVideoId, setActiveVideoId] = useState<string | null>(null);
  const [activeScreenCount, setActiveScreenCount] = useState<ScreenCount>(10);
  const [mountedScreens, setMountedScreens] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [tileKeys, setTileKeys] = useState<Record<number, number>>({});
  const [pausedTiles, setPausedTiles] = useState<Record<number, boolean>>({});
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const staggerTimerRef = useRef<number | null>(null);

  const previewVideoId = useMemo(() => extractYouTubeVideoId(urlInput), [urlInput]);

  useEffect(() => {
    if (!isPlaying) return;
    const id = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [isPlaying]);

  useEffect(() => {
    return () => {
      if (staggerTimerRef.current !== null) {
        window.clearInterval(staggerTimerRef.current);
      }
    };
  }, []);

  const stopAll = () => {
    if (staggerTimerRef.current !== null) {
      window.clearInterval(staggerTimerRef.current);
      staggerTimerRef.current = null;
    }
    setIsPlaying(false);
    setMountedScreens(0);
    setElapsedSeconds(0);
  };

  const launchScreens = (videoId: string, count: ScreenCount) => {
    if (staggerTimerRef.current !== null) {
      window.clearInterval(staggerTimerRef.current);
      staggerTimerRef.current = null;
    }

    setActiveVideoId(videoId);
    setActiveScreenCount(count);
    setPausedTiles({});
    setTileKeys({});
    setElapsedSeconds(0);
    setIsPlaying(true);

    if (staggerLaunch) {
      setMountedScreens(1);
      let current = 1;
      staggerTimerRef.current = window.setInterval(() => {
        current += 1;
        if (current >= count) {
          setMountedScreens(count);
          if (staggerTimerRef.current !== null) {
            window.clearInterval(staggerTimerRef.current);
            staggerTimerRef.current = null;
          }
        } else {
          setMountedScreens(current);
        }
      }, 280);
    } else {
      setMountedScreens(count);
    }
  };

  const handleLaunchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaveMessage(null);

    if (!previewVideoId) {
      setFormError('সঠিক YouTube ভিডিও লিংক দিন (যেমন: https://www.youtube.com/watch?v=...).');
      return;
    }

    if (!vpnConfirmed) {
      setFormError('শুরু করার আগে নিশ্চিত করুন যে আপনার ডিভাইসে VPN কানেক্ট করা আছে।');
      return;
    }

    if (!durationConfirmed) {
      setFormError('ভালো ফলাফলের জন্য নিশ্চিত করুন যে ভিডিওটির দৈর্ঘ্য ১৫ মিনিট বা তার বেশি।');
      return;
    }

    launchScreens(previewVideoId, selectedScreens);
  };

  const handleChangeActiveScreenCount = (count: ScreenCount) => {
    setSelectedScreens(count);
    if (activeVideoId && isPlaying) {
      launchScreens(activeVideoId, count);
    }
  };

  const handleReloadAll = () => {
    if (!activeVideoId) return;
    const next: Record<number, number> = {};
    for (let i = 0; i < activeScreenCount; i += 1) {
      next[i] = (tileKeys[i] ?? 0) + 1;
    }
    setTileKeys(next);
  };

  const handleReloadTile = (idx: number) => {
    setTileKeys((prev) => ({ ...prev, [idx]: (prev[idx] ?? 0) + 1 }));
    setPausedTiles((prev) => ({ ...prev, [idx]: false }));
  };

  const handleToggleTilePause = (idx: number) => {
    setPausedTiles((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const handleSaveSession = async () => {
    if (!user || !previewVideoId) return;
    setSaving(true);
    setFormError(null);
    setSaveMessage(null);

    const sessionId = `vid_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const cleanUrl = (urlInput.trim() || getYouTubeWatchUrl(previewVideoId)).slice(
      0,
      MAX_URL_LENGTH
    );
    const cleanTitle = (titleInput.trim() || `YouTube Video (${previewVideoId})`).slice(
      0,
      MAX_TITLE_LENGTH
    );

    try {
      await setDoc(doc(db, 'videoSessions', sessionId), {
        id: sessionId,
        userId: user.uid,
        videoId: previewVideoId,
        videoUrl: cleanUrl,
        title: cleanTitle,
        screenCount: selectedScreens,
        createdAt: serverTimestamp(),
      });
      setTitleInput('');
      setSaveMessage('ভিডিওটি আপনার সেভড লাইব্রেরিতে সংরক্ষণ হয়েছে।');
    } catch (error) {
      if (isQuotaExceededError(error)) {
        setFormError('ডেটাবেস কোটা শেষ হয়ে গেছে। আগামীকাল আবার চেষ্টা করুন।');
      } else {
        handleFirestoreError(error, OperationType.CREATE, `videoSessions/${sessionId}`);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSession = async (sessionId: string) => {
    try {
      await deleteDoc(doc(db, 'videoSessions', sessionId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `videoSessions/${sessionId}`);
    }
  };

  const activeRunningCount = useMemo(() => {
    if (!isPlaying) return 0;
    let count = 0;
    for (let i = 0; i < mountedScreens; i += 1) {
      if (!pausedTiles[i]) count += 1;
    }
    return count;
  }, [isPlaying, mountedScreens, pausedTiles]);

  const totalScreenMinutes = (elapsedSeconds * activeRunningCount) / 60;

  // LOCKED GATE
  if (!hasAccess) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="bg-[#13161C] border border-white/10 rounded-xl p-8 sm:p-12 text-center space-y-6">
          <div className="w-14 h-14 mx-auto rounded-xl bg-[#1C2029] border border-white/10 flex items-center justify-center">
            <Lock className="w-6 h-6 text-rose-400" />
          </div>
          <div className="space-y-2">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              মাল্টি-স্ক্রিন স্টুডিও লক করা আছে
            </h1>
            <p className="text-sm text-neutral-400 leading-relaxed max-w-lg mx-auto">
              ১০ বা ২০টি স্ক্রিনে YouTube ভিডিও চালাতে আপনার একটি সক্রিয় মেম্বারশিপ
              প্রয়োজন। bKash বা Nagad-এ পেমেন্ট সাবমিট করে অ্যাডমিন অ্যাপ্রুভাল পেলেই এই
              স্টুডিওটি সাথে সাথে আনলক হয়ে যাবে।
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {!user ? (
              <button
                type="button"
                onClick={onSignIn}
                className="px-6 py-3 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-lg transition-colors cursor-pointer"
              >
                গুগল লগইন করুন
              </button>
            ) : null}
            <button
              type="button"
              onClick={onGoToPayment}
              className="px-6 py-3 text-sm font-semibold text-white bg-[#1E232E] hover:bg-[#282F3D] border border-white/10 rounded-lg transition-colors cursor-pointer"
            >
              পেমেন্ট পেজে যান
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Top Studio Context Bar */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div className="space-y-1">
          <p className="text-xs text-neutral-400">
            {isAdmin && !membership
              ? 'অ্যাডমিন প্রিভিউ অ্যাক্সেস'
              : membership
                ? `${PLAN_MAP[membership.planId]?.nameBn} · মেয়াদ: ${formatDate(
                    membership.expiresAt
                  )}`
                : 'সক্রিয় মেম্বারশিপ'}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            মাল্টি-স্ক্রিন YouTube স্টুডিও
          </h1>
        </div>

        {/* Live Session Counters */}
        <div className="flex flex-wrap items-center gap-6 text-sm">
          <div>
            <p className="text-xs text-neutral-500">সক্রিয় স্ক্রিন</p>
            <p className="font-mono text-lg font-semibold text-white tabular-nums">
              {activeRunningCount} / {isPlaying ? activeScreenCount : selectedScreens}
            </p>
          </div>
          <div>
            <p className="text-xs text-neutral-500">সময়</p>
            <p className="font-mono text-lg font-semibold text-white tabular-nums">
              {formatTimer(elapsedSeconds)}
            </p>
          </div>
          <div>
            <p className="text-xs text-neutral-500">আনুমানিক স্ক্রিন-মিনিট</p>
            <p className="font-mono text-lg font-semibold text-emerald-400 tabular-nums">
              {totalScreenMinutes.toFixed(1)} min
            </p>
          </div>
        </div>
      </div>

      {/* Control Panel */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleLaunchSubmit}
          className="lg:col-span-8 bg-[#13161C] border border-white/10 rounded-xl p-6 space-y-6"
        >
          {/* Step 1: Video Link */}
          <div className="space-y-2">
            <label htmlFor="ytLink" className="block text-sm font-semibold text-white">
              ১. ১৫+ মিনিটের YouTube ভিডিও লিংক দিন
            </label>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                id="ytLink"
                type="text"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                className="flex-1 px-4 py-3 bg-[#0B0D10] border border-white/15 focus:border-rose-500 rounded-lg text-sm text-white placeholder:text-neutral-600 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleSaveSession}
                disabled={!previewVideoId || saving}
                className="inline-flex items-center justify-center gap-2 px-4 py-3 text-xs font-medium text-neutral-200 bg-[#1E232E] hover:bg-[#282F3D] border border-white/10 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
              >
                <Bookmark className="w-4 h-4" />
                <span>{saving ? 'সেভ হচ্ছে...' : 'সেভ করুন'}</span>
              </button>
            </div>
            {previewVideoId && (
              <div className="flex flex-col sm:flex-row gap-3 pt-2 items-start sm:items-center">
                <img
                  src={getYouTubeThumbnailUrl(previewVideoId)}
                  alt="YouTube video preview"
                  referrerPolicy="no-referrer"
                  className="w-32 aspect-video rounded-md object-cover border border-white/10 bg-[#0B0D10] shrink-0"
                />
                <div className="flex-1 space-y-1.5 w-full">
                  <p className="text-xs font-mono text-emerald-400">
                    ভিডিও আইডি শনাক্ত হয়েছে: {previewVideoId}
                  </p>
                  <input
                    type="text"
                    value={titleInput}
                    onChange={(e) => setTitleInput(e.target.value)}
                    placeholder="সেভ করার জন্য ঐচ্ছিক নাম দিন (যেমন: আমার ১৫ মিনিটের ভ্লগ)"
                    maxLength={MAX_TITLE_LENGTH}
                    className="w-full px-3 py-1.5 bg-[#0B0D10] border border-white/10 rounded-md text-xs text-white placeholder:text-neutral-600 focus:outline-none focus:border-white/30"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Step 2: Screen Count Selector */}
          <div className="space-y-2.5">
            <p className="text-sm font-semibold text-white">২. কতগুলো স্ক্রিনে চালাতে চান?</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {SCREEN_OPTIONS.map((opt) => {
                const selected = selectedScreens === opt.count;
                return (
                  <button
                    key={opt.count}
                    type="button"
                    onClick={() => handleChangeActiveScreenCount(opt.count)}
                    className={`px-4 py-3.5 rounded-lg border text-left transition-colors cursor-pointer ${
                      selected
                        ? 'bg-rose-600/15 border-rose-500 text-white'
                        : 'bg-[#0B0D10] border-white/10 text-neutral-300 hover:border-white/25'
                    }`}
                  >
                    <p className="font-display text-base font-bold">{opt.labelBn}</p>
                    <p className="text-xs text-neutral-400">{opt.noteBn}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 3: VPN & 15+ min Checklist */}
          <div className="grid sm:grid-cols-2 gap-3 pt-1">
            <label className="flex items-start gap-3 p-3.5 rounded-lg bg-[#0B0D10] border border-white/10 cursor-pointer hover:border-white/20">
              <input
                type="checkbox"
                checked={vpnConfirmed}
                onChange={(e) => setVpnConfirmed(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-rose-600 cursor-pointer"
              />
              <span className="text-xs text-neutral-300 leading-relaxed">
                আমি আমার ডিভাইসে <strong className="text-white">VPN কানেক্ট</strong> করে নিয়েছি।
              </span>
            </label>
            <label className="flex items-start gap-3 p-3.5 rounded-lg bg-[#0B0D10] border border-white/10 cursor-pointer hover:border-white/20">
              <input
                type="checkbox"
                checked={durationConfirmed}
                onChange={(e) => setDurationConfirmed(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-rose-600 cursor-pointer"
              />
              <span className="text-xs text-neutral-300 leading-relaxed">
                ভিডিওটির দৈর্ঘ্য <strong className="text-white">১৫ মিনিট বা তার বেশি</strong>।
              </span>
            </label>
          </div>

          {/* Options Row */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => setMuteAll((p) => !p)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                muteAll
                  ? 'bg-[#1D222C] border-white/25 text-white'
                  : 'bg-[#0B0D10] border-white/10 text-neutral-400'
              }`}
            >
              {muteAll ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              <span>{muteAll ? 'মিউট অন (অটোপ্লের জন্য)' : 'সাউন্ড অন'}</span>
            </button>

            <button
              type="button"
              onClick={() => setLoopVideo((p) => !p)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                loopVideo
                  ? 'bg-[#1D222C] border-white/25 text-white'
                  : 'bg-[#0B0D10] border-white/10 text-neutral-400'
              }`}
            >
              <Repeat className="w-3.5 h-3.5" />
              <span>{loopVideo ? 'লুপ অন' : 'লুপ অফ'}</span>
            </button>

            <button
              type="button"
              onClick={() => setStaggerLaunch((p) => !p)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                staggerLaunch
                  ? 'bg-[#1D222C] border-white/25 text-white'
                  : 'bg-[#0B0D10] border-white/10 text-neutral-400'
              }`}
            >
              <MonitorPlay className="w-3.5 h-3.5" />
              <span>{staggerLaunch ? 'স্মুথ লোডিং অন' : 'একসাথে লোড'}</span>
            </button>
          </div>

          {formError && (
            <div
              role="alert"
              className="flex items-start gap-2 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-sm text-rose-300"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {saveMessage && (
            <p role="status" className="text-xs text-emerald-400">
              {saveMessage}
            </p>
          )}

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-white/10">
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>{selectedScreens}টি স্ক্রিনে প্লে করুন</span>
            </button>

            {isPlaying && (
              <>
                <button
                  type="button"
                  onClick={handleReloadAll}
                  className="inline-flex items-center gap-2 px-4 py-3 text-sm font-medium text-neutral-200 bg-[#1E232E] hover:bg-[#282F3D] border border-white/10 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>সব রিলোড</span>
                </button>
                <button
                  type="button"
                  onClick={stopAll}
                  className="inline-flex items-center gap-2 px-4 py-3 text-sm font-medium text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Square className="w-4 h-4 fill-current" />
                  <span>সব বন্ধ করুন</span>
                </button>
              </>
            )}
          </div>
        </form>

        {/* Side Guide: VPN + Saved Videos */}
        <div className="lg:col-span-4 space-y-6">
          <div className="bg-[#13161C] border border-white/10 rounded-xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-white">
              <Globe className="w-4 h-4 text-rose-400" />
              <h2 className="font-display text-sm font-semibold">প্রস্তাবিত VPN লোকেশন</h2>
            </div>
            <p className="text-xs text-neutral-400 leading-relaxed">
              সেশন শুরুর আগে নিচের যেকোনো একটি লোকেশনে VPN কানেক্ট করে ব্রাউজার রিফ্রেশ দিন:
            </p>
            <ul className="space-y-1.5 text-xs text-neutral-300">
              {RECOMMENDED_VPN_REGIONS.map((region) => (
                <li key={region} className="py-1 border-b border-white/5 last:border-0">
                  {region}
                </li>
              ))}
            </ul>
            <p className="text-[11px] text-neutral-500 pt-1">
              টিপস: ২০ স্ক্রিন চালানোর সময় ব্রাউজারের অন্য ভারী ট্যাব বন্ধ রাখলে এবং মিউট অন
              রাখলে সবচেয়ে ভালো পারফরম্যান্স পাবেন।
            </p>
          </div>

          <div className="bg-[#13161C] border border-white/10 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-white">সেভড ভিডিওসমূহ</h2>
              <span className="font-mono text-xs text-neutral-400 tabular-nums">
                {savedSessions.length}
              </span>
            </div>

            {savedSessions.length === 0 ? (
              <p className="text-xs text-neutral-500 py-2">
                কোনো ভিডিও এখনও সেভ করা হয়নি। লিংক পেস্ট করে &quot;সেভ করুন&quot; বাটনে ক্লিক করুন।
              </p>
            ) : (
              <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                {savedSessions.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#0B0D10] border border-white/10"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setUrlInput(item.videoUrl);
                        setSelectedScreens(item.screenCount);
                        setTitleInput(item.title);
                      }}
                      className="text-left min-w-0 flex-1 cursor-pointer"
                    >
                      <p className="text-xs font-medium text-white truncate">{item.title}</p>
                      <p className="text-[11px] text-neutral-400 font-mono tabular-nums">
                        {item.screenCount} screens · {item.videoId}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSession(item.id)}
                      aria-label="Delete saved video"
                      className="p-1.5 text-neutral-500 hover:text-rose-400 rounded cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Multi-Screen Video Grid */}
      {isPlaying && activeVideoId ? (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg font-semibold text-white">
              চলমান গ্রিড · {activeScreenCount}টি স্ক্রিন
            </h2>
            <a
              href={getYouTubeWatchUrl(activeVideoId)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs text-neutral-400 hover:text-white transition-colors"
            >
              <span>YouTube-এ দেখুন</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          <div
            className={`grid gap-3 ${
              activeScreenCount >= 20
                ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5'
                : activeScreenCount >= 10
                  ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5'
                  : activeScreenCount >= 6
                    ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                    : 'grid-cols-1 sm:grid-cols-2'
            }`}
          >
            {Array.from({ length: activeScreenCount }, (_, idx) => {
              const isMounted = idx < mountedScreens;
              const isPaused = Boolean(pausedTiles[idx]);
              const tileVersion = tileKeys[idx] ?? 0;

              return (
                <div
                  key={`${activeVideoId}_${idx}_${tileVersion}`}
                  className="bg-[#13161C] border border-white/10 rounded-lg overflow-hidden flex flex-col"
                >
                  <div className="aspect-video bg-[#08090C] relative">
                    {isMounted && !isPaused ? (
                      <iframe
                        src={buildYouTubeEmbedUrl(activeVideoId, {
                          autoplay: true,
                          mute: muteAll,
                          loop: loopVideo,
                        })}
                        title={`YouTube screen ${idx + 1}`}
                        className="w-full h-full border-0"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                        referrerPolicy="strict-origin-when-cross-origin"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center text-neutral-500 gap-1.5 text-xs">
                        <MonitorPlay className="w-6 h-6 opacity-50" />
                        <span>{isPaused ? 'বন্ধ আছে' : 'লোড হচ্ছে...'}</span>
                      </div>
                    )}
                  </div>
                  <div className="px-3 py-2 flex items-center justify-between border-t border-white/5 text-xs">
                    <span className="font-mono text-neutral-400 tabular-nums">
                      স্ক্রিন {String(idx + 1).padStart(2, '0')}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleReloadTile(idx)}
                        className="text-neutral-400 hover:text-white cursor-pointer"
                        title="Reload this screen"
                        aria-label={`Reload screen ${idx + 1}`}
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleTilePause(idx)}
                        className="text-neutral-400 hover:text-rose-400 cursor-pointer text-[11px]"
                      >
                        {isPaused ? 'চালু' : 'পজ'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : (
        <section className="bg-[#13161C] border border-dashed border-white/15 rounded-xl py-16 px-6 text-center space-y-3">
          <MonitorPlay className="w-8 h-8 mx-auto text-neutral-600" />
          <p className="font-display text-base font-semibold text-neutral-300">
            এখনও কোনো ভিডিও চালু হয়নি
          </p>
          <p className="text-xs text-neutral-500 max-w-md mx-auto">
            উপরে একটি ১৫+ মিনিটের YouTube ভিডিও লিংক দিন, ১০ বা ২০ স্ক্রিন সিলেক্ট করুন,
            VPN ও সময় কনফার্ম করে &quot;প্লে করুন&quot; বাটনে ক্লিক করুন।
          </p>
        </section>
      )}
    </div>
  );
}
