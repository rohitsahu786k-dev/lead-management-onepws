import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const ONEPWS_TOKENS = {
  brandRed: '#E3262B',
  brandRedDeep: '#981C23',
  brandRedSoft: '#FFF0F0',
  ink: '#222225',
  muted: '#747477',
  border: '#E9E5E5',
  canvas: '#F7F6F6',
  surface: '#FFFFFF',
} as const;
