"use client";

import React, { useEffect } from "react";
import {
  CheckCircle2,
  Lock,
  AlertTriangle,
  RefreshCw,
  X,
  FileEdit,
  Snowflake,
  Flame,
  Loader2,
} from "lucide-react";
import { clsx } from "clsx";

export function Button({
  children,
  variant = "primary",
  size = "md",
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "lime" | "secondary" | "danger" | "ghost";
  size?: "sm" | "md" | "lg";
}) {
  const variantStyles = {
    primary:
      "bg-[#382429] text-[#FAF9F6] hover:bg-[#2A1A1E] border border-[#382429] disabled:bg-[#C6BEB4] disabled:border-[#C6BEB4] disabled:text-[#FAF9F6]",
    lime:
      "bg-[#C2E14A] text-[#1F1618] hover:bg-[#B4D43A] border border-[#C2E14A] disabled:bg-[#DDD6CB] disabled:border-[#DDD6CB] disabled:text-[#6B615A]",
    secondary:
      "bg-[#EAE6DD] text-[#24181C] hover:bg-[#DDD6CB] border border-transparent disabled:opacity-50",
    danger:
      "bg-[#B91C1C] text-white hover:bg-[#991B1B] border border-[#B91C1C] disabled:opacity-50",
    ghost:
      "bg-transparent text-[#5B524B] hover:bg-[#EAE6DD] border border-transparent disabled:opacity-50",
  }[variant];

  const sizeStyles = {
    sm: "min-h-[38px] px-3.5 py-1.5 text-sm",
    md: "min-h-[44px] px-5 py-2 text-sm",
    lg: "min-h-[50px] px-6 py-3 text-base",
  }[size];

  return (
    <button
      {...props}
      className={clsx(
        "inline-flex items-center justify-center gap-2 rounded-full font-bold transition-colors active:scale-[0.98] cursor-pointer disabled:cursor-not-allowed disabled:active:scale-100",
        variantStyles,
        sizeStyles,
        className
      )}
    >
      {children}
    </button>
  );
}

export function Input({
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={clsx(
        "min-h-[46px] w-full rounded-[16px] border border-[#E0D9CE] bg-[#FAF9F6] px-4 py-2.5 text-sm text-[#24181C] placeholder:text-[#7A7068] focus:border-[#382429] focus:bg-white focus:outline-none",
        className
      )}
    />
  );
}

export function Select({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={clsx(
        "min-h-[46px] w-full rounded-[16px] border border-[#E0D9CE] bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-[#24181C] focus:border-[#382429] focus:bg-white focus:outline-none",
        className
      )}
    >
      {children}
    </select>
  );
}

export function Textarea({
  className,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className={clsx(
        "w-full rounded-[16px] border border-[#E0D9CE] bg-[#FAF9F6] px-4 py-3 text-sm text-[#24181C] placeholder:text-[#7A7068] focus:border-[#382429] focus:bg-white focus:outline-none",
        className
      )}
    />
  );
}

export function StatusBadge({
  status,
  reasonCode,
  darkSurface = false,
}: {
  status: string;
  reasonCode?: string;
  darkSurface?: boolean;
}) {
  const map: Record<
    string,
    { label: string; style: string; darkStyle?: string; Icon: React.ComponentType<{ className?: string }> }
  > = {
    OPEN: {
      label: "Dibuka",
      style: "bg-[#E7F4BA] text-[#1E4343]",
      darkStyle: "bg-[#C2E14A] text-[#1F1618]",
      Icon: CheckCircle2,
    },
    SCHEDULED: {
      label: "Belum Mulai",
      style: "bg-[#E0F2FE] text-[#075985]",
      Icon: Snowflake,
    },
    CLOSED: {
      label: "Ditutup",
      style: "bg-[#E0F2FE] text-[#075985]",
      Icon: Lock,
    },
    ENDED: {
      label: "Selesai",
      style: "bg-[#FFEDD5] text-[#9A3412]",
      Icon: Flame,
    },
  };

  const entry =
    status === "CLOSED" && reasonCode === "ENDED"
      ? map.ENDED
      : (map[status] ?? map.CLOSED);
  const Icon = entry.Icon;

  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold",
        darkSurface && entry.darkStyle ? entry.darkStyle : entry.style
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{entry.label}</span>
    </span>
  );
}

export function Modal({
  open,
  title,
  onClose,
  children,
  maxWidth = "max-w-2xl",
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#24181C]/50 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={clsx(
          "max-h-[90vh] w-full overflow-y-auto rounded-t-[28px] bg-[#FAF9F6] p-5 sm:rounded-[28px] sm:p-6 shadow-xl",
          maxWidth
        )}
      >
        <div className="mb-4 flex items-center justify-between gap-4 border-b border-[#E0D9CE] pb-3.5">
          <h2 id="modal-title" className="text-lg font-extrabold text-[#24181C]">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-full bg-[#EAE6DD] text-[#24181C] hover:bg-[#DDD6CB]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  details,
  confirmLabel = "Ya, Lanjutkan",
  confirmVariant,
  danger = false,
  loading = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  details?: React.ReactNode;
  confirmLabel?: string;
  confirmVariant?: "primary" | "lime" | "danger" | "secondary";
  danger?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const variant = confirmVariant ?? (danger ? "danger" : "primary");
  return (
    <Modal open={open} title={title} onClose={onCancel} maxWidth="max-w-md">
      <div className="mb-5 space-y-3">
        {details}
        <p className="text-sm leading-relaxed text-[#5B524B]">{message}</p>
      </div>
      <div className="flex flex-wrap justify-end gap-2.5">
        <Button type="button" variant="secondary" onClick={onCancel} disabled={loading}>
          Batal
        </Button>
        <Button
          type="button"
          variant={variant}
          onClick={onConfirm}
          disabled={loading}
        >
          {loading ? "Memproses..." : confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-[28px] border border-dashed border-[#D3CBBF] bg-[#FAF9F6] px-6 py-9 text-left">
      <h3 className="text-base font-extrabold text-[#24181C]">{title}</h3>
      <p className="mt-1.5 max-w-prose text-sm text-[#5B524B]">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function LoadingSpinner({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <Loader2
      className={clsx("animate-spin text-[#1E4343]", className)}
      aria-hidden="true"
    />
  );
}

/** Pill indikator loading yang jelas, diumumkan ke pembaca layar. */
export function LoadingIndicator({
  label = "Memuat data…",
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <span
      role="status"
      aria-live="polite"
      className={clsx(
        "inline-flex items-center gap-2 rounded-full bg-[#1E4343] px-3.5 py-1.5 text-xs font-extrabold text-[#FAF9F6] shadow-md",
        className
      )}
    >
      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#C2E14A]" aria-hidden="true" />
      {label}
    </span>
  );
}

/**
 * Overlay loading di atas konten lama: konten tetap terlihat (diredupkan oleh
 * pemanggil) sehingga layout tidak melompat, pill spinner melayang di atasnya.
 * Letakkan di dalam container `relative`.
 */
export function LoadingOverlay({ label = "Memuat data…" }: { label?: string }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex items-start justify-center pt-6">
      <LoadingIndicator label={label} />
    </div>
  );
}

/** Skeleton halaman penuh untuk loading.tsx (perpindahan halaman). */
export function PageLoading({
  title = "Memuat halaman…",
  rows = 3,
}: {
  title?: string;
  rows?: number;
}) {
  return (
    <div className="mx-auto w-full max-w-5xl space-y-4 px-4 py-6" aria-busy="true">
      <div className="flex items-center gap-3">
        <h1 className="text-2xl font-extrabold text-[#24181C]">{title}</h1>
        <LoadingIndicator label="Memuat…" />
      </div>
      <SkeletonList rows={rows} />
    </div>
  );
}

export function SkeletonList({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3" role="status" aria-busy="true" aria-label="Memuat data">
      <LoadingIndicator />
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className="h-24 w-full animate-pulse rounded-[28px] bg-[#FAF9F6] p-5"
        >
          <div className="h-4 w-44 rounded-full bg-[#EAE6DD]" />
          <div className="mt-3 h-3 w-64 rounded-full bg-[#EFECE6]" />
        </div>
      ))}
    </div>
  );
}

export function ErrorBanner({
  title,
  message,
  onRetry,
}: {
  title: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col gap-3 rounded-[24px] border border-[#FCA5A5] bg-[#FEE2E2] p-4 text-[#991B1B] sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/80 text-[#B91C1C]">
          <AlertTriangle className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <p className="text-sm font-extrabold">{title}</p>
          <p className="text-sm text-[#7F1D1D]">{message}</p>
        </div>
      </div>
      {onRetry ? (
        <Button type="button" variant="secondary" size="sm" onClick={onRetry}>
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Coba Lagi
        </Button>
      ) : null}
    </div>
  );
}
