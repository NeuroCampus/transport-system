import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

function parseTimestamp(ts?: string | null): Date | null {
  if (!ts) return null;
  const normalized = ts.endsWith('Z') || ts.includes('+') ? ts : `${ts}Z`;
  const d = new Date(normalized);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatTime12(ts?: string | null): string {
  const d = parseTimestamp(ts);
  if (!d) return '—';
  return d.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

export function formatDateTime12(ts?: string | null): string {
  const d = parseTimestamp(ts);
  if (!d) return '—';
  return d.toLocaleString('en-US', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateEmail(email: string): string | null {
  const trimmed = email.trim();
  if (!trimmed) return 'Email address is required.';
  if (!EMAIL_RE.test(trimmed)) return 'Please enter a valid email address (e.g. name@college.edu).';
  return null;
}

export function validateAndFormatPhone(phone: string): {
  valid: boolean;
  formatted: string | null;
  error?: string;
} {
  const raw = phone.trim();
  if (!raw) return { valid: true, formatted: null };

  const cleaned = raw.replace(/[\s\-()]/g, '');
  if (/^[6-9]\d{9}$/.test(cleaned)) {
    return { valid: true, formatted: `+91-${cleaned}` };
  }
  if (/^91[6-9]\d{9}$/.test(cleaned)) {
    return { valid: true, formatted: `+91-${cleaned.slice(2)}` };
  }
  if (/^\+91[6-9]\d{9}$/.test(cleaned)) {
    return { valid: true, formatted: `+91-${cleaned.slice(3)}` };
  }
  if (/^\+[1-9]\d{6,14}$/.test(cleaned)) {
    return { valid: true, formatted: cleaned };
  }

  return {
    valid: false,
    formatted: null,
    error: 'Enter a valid 10-digit mobile number (e.g. 9876543210 or +91-9876543210).',
  };
}

export function validateStopInputs(
  name: string,
  latStr: string,
  lngStr: string,
  radiusStr?: string
): string | null {
  if (name.trim().length < 2) return 'Stop name must be at least 2 characters.';
  const lat = Number(latStr);
  const lng = Number(lngStr);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    return 'Latitude must be between -90 and 90.';
  }
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
    return 'Longitude must be between -180 and 180.';
  }
  if (radiusStr !== undefined && radiusStr.trim() !== '') {
    const r = Number(radiusStr);
    if (!Number.isFinite(r) || r < 20 || r > 5000) {
      return 'Geofence radius must be between 20m and 5000m.';
    }
  }
  return null;
}

export function validateBusInputs(busNumber: string, capacityStr: string): string | null {
  if (busNumber.trim().length < 3) return 'Bus number must be at least 3 characters (e.g. KA-01-F-1234).';
  const cap = Number(capacityStr);
  if (!Number.isInteger(cap) || cap < 5 || cap > 120) {
    return 'Bus capacity must be a whole number between 5 and 120 seats.';
  }
  return null;
}
