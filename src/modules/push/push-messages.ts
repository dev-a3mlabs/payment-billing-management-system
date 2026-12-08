import { NTFY_PRIORITY, type NtfyMessage } from '../../integrations/ntfy/ntfy.types.js';
import type { DeviceInfo } from '../../utils/device.js';
import type { LoginSignals } from '../security-alert/security-alert.service.js';

// Every user sees times in IST. No IP addresses are ever sent.
const IST = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

type Place = { city?: string | null; countryCode?: string | null };

export type LoginDetails = { device?: DeviceInfo; place: Place; signals: LoginSignals; at: Date };

const formatTime = (date: Date) => `${IST.format(date)} IST`;

const formatPlace = ({ city, countryCode }: Place) => [city, countryCode].filter(Boolean).join(', ') || 'Unknown location';

// e.g. "Chrome 131 on Windows 10 (desktop)"
const formatDevice = (device?: DeviceInfo) => {
  const browser = [device?.browserName, device?.browserVersion?.split('.')[0]].filter(Boolean).join(' ');
  const os = [device?.os, device?.osVersion].filter(Boolean).join(' ');
  const text = [browser, os].filter(Boolean).join(' on ');
  if (!text) return 'Unknown device';

  return device?.deviceType ? `${text} (${device.deviceType})` : text;
};

const loginTitle = ({ isNewDevice, isNewLocation }: LoginSignals) => {
  if (isNewDevice && isNewLocation) return 'Login from a new device and location';
  if (isNewDevice) return 'Login from a new device';
  if (isNewLocation) return 'Login from a new location';
  return 'New login to your account';
};

const lines = (...parts: string[]) => parts.join('\n');

export const pushMessages = {
  // One push per login; a warning, when there is one, is part of it.
  login: ({ device, place, signals, at }: LoginDetails): NtfyMessage => {
    if (signals.travel) {
      const { from, to, distanceKm, minutes } = signals.travel;
      return {
        title: 'Unusual login activity',
        message: lines(
          `Login from ${formatPlace(to)}, ${minutes} minutes after a login from ${formatPlace(from)} (${distanceKm} km).`,
          formatDevice(device),
          formatTime(at),
          "If this wasn't you, open the panel and secure your account now.",
        ),
        priority: NTFY_PRIORITY.urgent,
        tags: ['rotating_light'],
      };
    }

    const warned = signals.isNewDevice || signals.isNewLocation;
    return {
      title: loginTitle(signals),
      message: lines(
        formatDevice(device),
        formatPlace(place),
        formatTime(at),
        warned
          ? "If this wasn't you, log out this device and change your password."
          : 'Not you? Open the panel and log out this device.',
      ),
      priority: warned ? NTFY_PRIORITY.high : NTFY_PRIORITY.default,
      tags: [warned ? 'warning' : 'lock'],
    };
  },

  // A wrong MFA code means someone already knew the password, so it is urgent.
  failedLogin: ({ device, place, at, wrongCode }: Omit<LoginDetails, 'signals'> & { wrongCode: boolean }): NtfyMessage => ({
    title: wrongCode ? 'Wrong verification code entered' : 'Wrong password entered',
    message: lines(
      formatDevice(device),
      formatPlace(place),
      formatTime(at),
      wrongCode
        ? "Your correct password was used. If this wasn't you, change your password now."
        : "If this wasn't you, someone is trying to log in to your account. Change your password.",
    ),
    priority: wrongCode ? NTFY_PRIORITY.urgent : NTFY_PRIORITY.high,
    tags: [wrongCode ? 'rotating_light' : 'warning'],
  }),

  accountLocked: (attempts: number, at: Date): NtfyMessage => ({
    title: 'Your account was locked',
    message: lines(
      `Locked after ${attempts} wrong attempts.`,
      formatTime(at),
      'Contact your administrator to unlock it.',
    ),
    priority: NTFY_PRIORITY.urgent,
    tags: ['lock'],
  }),

  failedLoginSpike: (failures: number, windowMinutes: number): NtfyMessage => ({
    title: 'Failed login attempts',
    message: lines(
      `${failures} wrong password attempts on your account in the last ${windowMinutes} minutes.`,
      "If this wasn't you, change your password.",
    ),
    priority: NTFY_PRIORITY.high,
    tags: ['warning'],
  }),

  accountChanged: (fields: string[], at: Date): NtfyMessage => ({
    title: 'Your account details were changed',
    message: lines(
      `Changed: ${fields.join(', ')}`,
      formatTime(at),
      "If this wasn't you, contact your administrator immediately.",
    ),
    priority: NTFY_PRIORITY.high,
    tags: ['warning'],
  }),

  test: (): NtfyMessage => ({
    title: 'Test notification',
    message: 'Phone notifications are working.',
    priority: NTFY_PRIORITY.default,
    tags: ['white_check_mark'],
  }),
};
