import { useEffect, useState } from 'react';
import { CheckCircle2, Download, FileDown, LogOut, Mail, Send, X } from 'lucide-react';
import type { User } from 'firebase/auth';
import { downloadBlob } from '../utils/exports';
import {
  clearCachedGmailToken,
  getGmailSession,
  initGmailAuth,
  signInForGmail,
  signOutGmail,
} from '../lib/gmailAuth';
import { buildEmlDraftBlob, isValidEmail, sendViaGmail } from '../utils/gmailClient';
import { GoogleSignInButton } from './GoogleSignInButton';

export interface EmailDraftPayload {
  subject: string;
  body: string;
  attachment?: {
    filename: string;
    contentType: string;
    blob: Blob;
  };
}

interface EmailModalProps {
  draft: EmailDraftPayload | null;
  onClose: () => void;
}

export function EmailModal({ draft, onClose }: EmailModalProps) {
  const [user, setUser] = useState<User | null>(() => getGmailSession().user);
  const [token, setToken] = useState<string | null>(() => getGmailSession().accessToken);
  const [signingIn, setSigningIn] = useState(false);

  const [to, setTo] = useState('');
  const [cc, setCc] = useState('');
  const [subject, setSubject] = useState('');
  const [note, setNote] = useState('');
  const [step, setStep] = useState<'compose' | 'confirm' | 'sent'>('compose');
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    const unsub = initGmailAuth((u, t) => {
      setUser(u);
      setToken(t);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!draft) return;
    setSubject(draft.subject);
    setNote('');
    setStep('compose');
    setFeedback(null);
  }, [draft]);

  useEffect(() => {
    if (!draft) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [draft, onClose]);

  if (!draft) return null;

  const fullBody = note.trim() ? `${note.trim()}\n\n---\n\n${draft.body}` : draft.body;

  const parseEmails = (val: string) =>
    val
      .split(/[,;\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);

  const toList = parseEmails(to);
  const ccList = parseEmails(cc);

  const handleSignIn = async () => {
    setSigningIn(true);
    setFeedback(null);
    try {
      const res = await signInForGmail();
      setUser(res.user);
      setToken(res.accessToken);
    } catch {
      setFeedback({
        kind: 'err',
        text: 'Sign-in was cancelled or blocked. Allow pop-ups and try again, or download the email draft below.',
      });
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOutGmail();
    setUser(null);
    setToken(null);
    setStep('compose');
  };

  const handleProceedToConfirm = () => {
    setFeedback(null);
    if (!user || !token) {
      setFeedback({ kind: 'err', text: 'Please sign in with Google first, or download the email draft.' });
      return;
    }
    if (toList.length === 0) {
      setFeedback({ kind: 'err', text: 'Enter at least one recipient email address.' });
      return;
    }
    const invalid = [...toList, ...ccList].filter((e) => !isValidEmail(e));
    if (invalid.length > 0) {
      setFeedback({ kind: 'err', text: `Check the email address format: ${invalid.join(', ')}` });
      return;
    }
    if (!subject.trim()) {
      setFeedback({ kind: 'err', text: 'Please add a subject line.' });
      return;
    }
    setStep('confirm');
  };

  const handleSendConfirmed = async () => {
    if (!user || !token) return;
    setSending(true);
    setFeedback(null);
    try {
      await sendViaGmail(token, {
        from: user.email || '',
        to: toList,
        cc: ccList,
        subject: subject.trim(),
        body: fullBody,
        attachment: draft.attachment,
      });
      setStep('sent');
      setFeedback({
        kind: 'ok',
        text: `Your email was sent from ${user.email} to ${toList.join(', ')}.`,
      });
    } catch (err: any) {
      if (err?.status === 401) {
        clearCachedGmailToken();
        setToken(null);
        setStep('compose');
      }
      setFeedback({
        kind: 'err',
        text: err?.message || 'Could not send the email. Try signing in again or download the email draft.',
      });
    } finally {
      setSending(false);
    }
  };

  const handleDownloadEml = async () => {
    try {
      const eml = await buildEmlDraftBlob({
        from: user?.email || undefined,
        to: toList,
        cc: ccList,
        subject: subject.trim() || draft.subject,
        body: fullBody,
        attachment: draft.attachment,
      });
      const safeName = (subject.trim() || 'report').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 48);
      downloadBlob(eml, `${safeName}.eml`);
    } catch {
      setFeedback({ kind: 'err', text: 'Could not prepare the email draft file.' });
    }
  };

  const attSizeKb = draft.attachment ? Math.max(1, Math.round(draft.attachment.blob.size / 1024)) : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Send email"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-white/60 dark:border-slate-700/80 bg-white/95 dark:bg-[#111a26]/95 backdrop-blur-md shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200/80 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <Mail className="w-4 h-4 text-[#0f6cbd] dark:text-[#4ba3e3]" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Share by Email
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close email dialog"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-sm">
          {/* Sender / Sign-in bar */}
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0f1722]/70 p-3.5 flex flex-wrap items-center justify-between gap-3">
            {user && token ? (
              <>
                <div className="text-xs">
                  <div className="text-slate-500 dark:text-slate-400">Sending from</div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100">{user.email}</div>
                </div>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800"
                >
                  <LogOut className="w-3.5 h-3.5" /> Sign out
                </button>
              </>
            ) : (
              <>
                <div className="text-xs text-slate-600 dark:text-slate-300 max-w-sm">
                  Sign in with Google to send this report directly from your own email address. Only permission to send emails is requested.
                </div>
                <GoogleSignInButton onClick={handleSignIn} disabled={signingIn} label={signingIn ? 'Opening Google...' : 'Sign in with Google'} />
              </>
            )}
          </div>

          {step === 'sent' ? (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 p-6 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-600 dark:text-emerald-400 mx-auto" />
              <div className="text-sm font-semibold text-emerald-900 dark:text-emerald-100">Email sent</div>
              <p className="text-xs text-emerald-800 dark:text-emerald-300">{feedback?.text}</p>
            </div>
          ) : step === 'confirm' ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0f1722]/60 p-4 space-y-2.5 text-xs">
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Please confirm before sending
              </div>
              <div className="grid grid-cols-[72px_1fr] gap-y-1.5 text-slate-700 dark:text-slate-300">
                <span className="text-slate-500">From</span>
                <span className="font-medium">{user?.email}</span>
                <span className="text-slate-500">To</span>
                <span className="font-medium break-all">{toList.join(', ')}</span>
                {ccList.length > 0 && (
                  <>
                    <span className="text-slate-500">CC</span>
                    <span className="break-all">{ccList.join(', ')}</span>
                  </>
                )}
                <span className="text-slate-500">Subject</span>
                <span className="font-medium">{subject}</span>
                {draft.attachment && (
                  <>
                    <span className="text-slate-500">File</span>
                    <span>
                      {draft.attachment.filename} ({attSizeKb} KB)
                    </span>
                  </>
                )}
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Recipient email (To)
                  </label>
                  <input
                    type="text"
                    value={to}
                    onChange={(e) => setTo(e.target.value)}
                    placeholder="name@company.com, lead@gmail.com"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#182334] text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    CC (optional)
                  </label>
                  <input
                    type="text"
                    value={cc}
                    onChange={(e) => setCc(e.target.value)}
                    placeholder="manager@company.com"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#182334] text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Subject
                </label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#182334] text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Personal note (optional)
                </label>
                <textarea
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Add a brief note for the recipient..."
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#182334] text-slate-900 dark:text-slate-100"
                />
              </div>

              {draft.attachment && (
                <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-[#182334] text-xs">
                  <span className="text-slate-700 dark:text-slate-300 truncate">
                    Attached file: {draft.attachment.filename} ({attSizeKb} KB)
                  </span>
                  <button
                    type="button"
                    onClick={() => downloadBlob(draft.attachment!.blob, draft.attachment!.filename)}
                    className="inline-flex items-center gap-1 text-[#0f6cbd] dark:text-[#4ba3e3] font-medium whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" /> Save file
                  </button>
                </div>
              )}

              <div>
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Message preview
                </span>
                <pre className="whitespace-pre-wrap text-xs p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0f1722] text-slate-700 dark:text-slate-300 max-h-36 overflow-y-auto font-sans">
                  {fullBody}
                </pre>
              </div>
            </>
          )}

          {feedback && step !== 'sent' && (
            <p className="text-xs font-medium text-red-700 dark:text-red-400">{feedback.text}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-t border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-[#182334]/40">
          <button
            type="button"
            onClick={handleDownloadEml}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <FileDown className="w-3.5 h-3.5" /> Download email draft (.eml)
          </button>

          <div className="flex items-center gap-2">
            {step === 'confirm' ? (
              <>
                <button
                  type="button"
                  onClick={() => setStep('compose')}
                  disabled={sending}
                  className="px-3 py-2 text-xs font-medium rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={handleSendConfirmed}
                  disabled={sending}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-[#0f6cbd] hover:bg-[#115ea3] text-white disabled:opacity-50 whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  {sending ? 'Sending...' : 'Confirm & Send'}
                </button>
              </>
            ) : step === 'sent' ? (
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-[#0f6cbd] text-white hover:bg-[#115ea3]"
              >
                Done
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-2 text-xs font-medium rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                {user && token && (
                  <button
                    type="button"
                    onClick={handleProceedToConfirm}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-[#0f6cbd] hover:bg-[#115ea3] text-white whitespace-nowrap"
                  >
                    <Send className="w-3.5 h-3.5" /> Review & Send
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
