// Temas de sala (puros): paletas do Nuvilandia (tons de céu, pastéis), claras e bem distintas. Sementes consecutivas (slots vizinhos)
// recebem temas diferentes; a ordem da lista alterna famílias de cor de propósito.
import type { RoomTheme } from './api';

const THEMES: readonly RoomTheme[] = [
  { carpet: '#c8dcf2', carpet2: '#bcd2ec', wall: { base: '#f2f7fd', trim: '#8fb2dd', pattern: 'stripes' }, accent: '#4a9be8', deskVariant: 'white', chairVariant: 'blue' },
  { carpet: '#d6cfee', carpet2: '#cbc3e8', wall: { base: '#f6f3fd', trim: '#a798d6', pattern: 'plain' }, accent: '#9b7be0', deskVariant: 'white', chairVariant: 'gray' },
  { carpet: '#c6e6da', carpet2: '#b8ddd0', wall: { base: '#f1faf6', trim: '#7cbfa6', pattern: 'wood_panel' }, accent: '#3fbf93', deskVariant: 'wood', chairVariant: 'green' },
  { carpet: '#f0d5c6', carpet2: '#e9c8b7', wall: { base: '#fdf4ef', trim: '#d9a184', pattern: 'plain' }, accent: '#f08a5d', deskVariant: 'wood', chairVariant: 'red' },
  { carpet: '#a9b6cc', carpet2: '#9dabc3', wall: { base: '#e6ebf3', trim: '#6a7a98', pattern: 'brick' }, accent: '#ffd36b', deskVariant: 'dark', chairVariant: 'black' },
  { carpet: '#ecd0dc', carpet2: '#e4c2d1', wall: { base: '#fcf3f7', trim: '#cf91ab', pattern: 'stripes' }, accent: '#ea7aa9', deskVariant: 'white', chairVariant: 'black' },
  { carpet: '#ece2bd', carpet2: '#e4d7ae', wall: { base: '#fcf9ec', trim: '#c9b46f', pattern: 'wood_panel' }, accent: '#e8b93c', deskVariant: 'wood', chairVariant: 'gray' },
  { carpet: '#c3e3ee', carpet2: '#b5d9e7', wall: { base: '#f0f9fc', trim: '#74b5cd', pattern: 'stripes' }, accent: '#2fb3d6', deskVariant: 'white', chairVariant: 'blue' },
  { carpet: '#cfd0e0', carpet2: '#c4c5d8', wall: { base: '#f3f3f9', trim: '#9093b6', pattern: 'plain' }, accent: '#6f74d8', deskVariant: 'dark', chairVariant: 'gray' },
  { carpet: '#ddd3c4', carpet2: '#d3c7b6', wall: { base: '#f8f4ee', trim: '#a8916f', pattern: 'wood_panel' }, accent: '#c98a4a', deskVariant: 'wood', chairVariant: 'black' },
];

export const THEME_COUNT = THEMES.length;

export function roomTheme(seed: number): RoomTheme {
  const n = THEMES.length;
  const t = THEMES[((Math.floor(seed) % n) + n) % n];
  return { ...t, wall: { ...t.wall } };
}
