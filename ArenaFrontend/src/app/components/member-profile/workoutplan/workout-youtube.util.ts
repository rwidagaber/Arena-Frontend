/** Pure helpers for resolving a workout video URL to a YouTube id/embed/thumbnail. */

export function getYouTubeVideoId(url: string | null | undefined): string | null {
  if (!url) return null;
  const patterns = [
    /\/shorts\/([a-zA-Z0-9_-]{11})/,
    /\/live\/([a-zA-Z0-9_-]{11})/,
    /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|\&v=)([^#\&\?]*).*/,
  ];
  for (const re of patterns) {
    const m = url.match(re);
    if (m) {
      const id = m[1]?.length === 11 ? m[1] : (m[2]?.length === 11 ? m[2] : null);
      if (id) return id;
    }
  }
  return null;
}

export function isKnownUnavailableVideo(url: string | null | undefined): boolean {
  if (!url) return false;
  return /UYCea886PPA/i.test(url);
}

export function getYouTubeEmbedUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (isKnownUnavailableVideo(url)) return null;
  if (url.includes('/results?') || url.includes('search_query=')) return null;
  const id = getYouTubeVideoId(url);
  if (!id) return null;
  // Use youtube-nocookie.com — privacy-enhanced domain that sometimes works
  // when the regular youtube.com embed shows "Video unavailable".
  return `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&modestbranding=1&playsinline=1`;
}

export function getYouTubeThumbnailUrl(url: string | null | undefined): string | null {
  const id = getYouTubeVideoId(url);
  return id ? `https://img.youtube.com/vi/${id}/hqdefault.jpg` : null;
}

export function canEmbedVideo(url: string | null | undefined): boolean {
  return !!getYouTubeEmbedUrl(url);
}
