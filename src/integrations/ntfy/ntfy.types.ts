// ntfy priorities: 3 is normal, 4 high, 5 urgent (overrides Do Not Disturb on Android).
export const NTFY_PRIORITY = {
  default: 3,
  high: 4,
  urgent: 5,
} as const;

export type NtfyPriority = (typeof NTFY_PRIORITY)[keyof typeof NTFY_PRIORITY];

export type NtfyMessage = {
  title: string;
  message: string;
  priority: NtfyPriority;
  // Emoji shortcodes the ntfy app shows before the title, e.g. "warning".
  tags: string[];
};

// The JSON body of a publish to the server root.
export type NtfyPublishRequest = NtfyMessage & {
  topic: string;
  click: string;
};
