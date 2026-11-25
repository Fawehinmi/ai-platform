import { BadRequestException } from '@nestjs/common';

/**
 * Turns a normal sharing link into the player address that can be shown in the page.
 * Only well-known video hosts are allowed, so lessons can't embed arbitrary sites.
 */
export function toEmbedUrl(input: string): string {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new BadRequestException('Enter a full video address starting with https://');
  }
  const host = url.hostname.replace(/^www\./, '').replace(/^m\./, '');

  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const id = url.searchParams.get('v') ?? url.pathname.match(/\/(?:embed|shorts|live)\/([\w-]{6,})/)?.[1];
    if (id) return `https://www.youtube-nocookie.com/embed/${id}`;
  }
  if (host === 'youtu.be') {
    const id = url.pathname.slice(1).split('/')[0];
    if (id) return `https://www.youtube-nocookie.com/embed/${id}`;
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const id = url.pathname.match(/(\d{5,})/)?.[1];
    if (id) return `https://player.vimeo.com/video/${id}`;
  }
  if (host === 'loom.com') {
    const id = url.pathname.match(/\/(?:share|embed)\/([\w]+)/)?.[1];
    if (id) return `https://www.loom.com/embed/${id}`;
  }
  if (host === 'drive.google.com') {
    const id = url.pathname.match(/\/file\/d\/([\w-]+)/)?.[1];
    if (id) return `https://drive.google.com/file/d/${id}/preview`;
  }
  throw new BadRequestException('Use a YouTube, Vimeo, Loom or Google Drive video link.');
}
