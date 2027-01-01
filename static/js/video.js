/**
 * Shows a video link the best way it can: a YouTube or Vimeo player, the
 * browser's own player for a video file, or else a plain link.
 */

function playerAddress(url) {
    const host = url.hostname.replace(/^(www|m)\./, '');
    const path = url.pathname.split('/').filter(Boolean);

    if (host === 'youtu.be' || host === 'youtube.com' || host === 'youtube-nocookie.com') {
        // youtu.be/ID, youtube.com/watch?v=ID, and /embed/ID, /shorts/ID or /live/ID
        const id = host === 'youtu.be' ? path[0] : url.searchParams.get('v') ?? path[1];
        if (/^[\w-]{11}$/.test(id ?? '')) return `https://www.youtube.com/embed/${id}`;
    }
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
        const at = path.findIndex(part => /^\d+$/.test(part));
        // Unlisted videos have a key, either after the number or as `h`
        const key = url.searchParams.get('h') ?? path[at + 1];
        if (at >= 0) {
            const query = /^[\da-f]+$/.test(key ?? '') ? `?h=${key}` : '';
            return `https://player.vimeo.com/video/${path[at]}${query}`;
        }
    }
    return null;
}

/**
 * Returns `{ kind, element }`, where kind is 'player', 'file' or 'link', or
 * null if this is not a web address.
 */
export function createVideoEmbed(videoUrl) {
    let url;
    try {
        url = new URL(videoUrl);
    } catch {
        return null;
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;

    const player = playerAddress(url);
    if (player) {
        const iframe = document.createElement('iframe');
        iframe.className = 'video-embed';
        iframe.title = 'Video';
        iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; fullscreen; gyroscope; picture-in-picture';
        iframe.referrerPolicy = 'strict-origin-when-cross-origin'; // YouTube refuses to play without it
        iframe.src = player;
        return { kind: 'player', element: iframe };
    }

    if (/\.(mp4|webm|ogg|mov)$/i.test(url.pathname)) {
        const video = document.createElement('video');
        video.className = 'video-embed';
        video.controls = true;
        video.src = url.href;
        return { kind: 'file', element: video };
    }

    const link = document.createElement('a');
    link.className = 'video-link';
    link.target = '_blank';
    link.rel = 'noopener';
    link.href = url.href;
    link.textContent = '📹 Watch Video';
    return { kind: 'link', element: link };
}
