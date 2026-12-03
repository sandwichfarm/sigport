/** Stroke icons, 24×24, one path per entry. Shared by the built-in adapters. */
export const ICONS = {
  key: ['M4 15a4 4 0 1 0 8 0a4 4 0 1 0-8 0', 'M11 12l9-9', 'M17 6l3 3', 'M15 8l2 2'],
  passkey: ['M5 7a4 4 0 1 0 8 0a4 4 0 1 0-8 0', 'M2 21v-1a6 6 0 0 1 9-5.2', 'M14.5 14a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0', 'M17 16.5V22', 'M17 19.5h2'],
  phone: ['M9 2h6a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z', 'M11 18h2'],
  plus: ['M12 5v14', 'M5 12h14'],
  eye: ['M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z', 'M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0'],
  compass: ['M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0', 'M15.5 8.5l-2 5-5 2 2-5z'],
  wallet: ['M3 7a2 2 0 0 1 2-2h13v4', 'M3 7v10a2 2 0 0 0 2 2h15V9H5a2 2 0 0 1-2-2z', 'M16 14h.01'],
} as const satisfies Record<string, readonly string[]>;
