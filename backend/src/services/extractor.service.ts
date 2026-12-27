import * as cheerio from 'cheerio';
import { isSafePublicUrl, isValidHttpUrl } from '../utils/url.utils.js';
import { PlatformService } from './platform.service.js';

export interface EnrichedMetadata {
  title: string | null;
  description: string | null;
  thumbnail_url: string | null;
  cover_source: string | null;
  cover_status: 'ready' | 'fallback' | 'failed';
  author_name: string | null;
  extracted_text: string | null;
  platform: string;
}

export class ExtractorService {
  private static BROWSER_UA =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

  private static async fetchPublicHtml(
    initialUrl: string,
    signal: AbortSignal,
    allowUrl = isSafePublicUrl,
    headOnly = false
  ): Promise<{ html: string; url: string } | null> {
    let url = initialUrl;
    for (let redirects = 0; redirects <= 3; redirects++) {
      if (!isSafePublicUrl(url) || !allowUrl(url)) return null;
      const parsedUrl = new URL(url);
      if (parsedUrl.username || parsedUrl.password || parsedUrl.hostname.startsWith('[')) return null;
      const response = await fetch(url, {
        redirect: 'manual',
        headers: { Accept: 'text/html', 'User-Agent': 'BookMyMark/1.1' },
        signal
      });
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        await response.body?.cancel();
        const location = response.headers.get('location');
        if (!location) return null;
        url = new URL(location, url).href;
        continue;
      }
      const type = response.headers.get('content-type');
      if (!response.ok || !response.body || (type && !/text\/html|application\/xhtml\+xml/i.test(type))) {
        await response.body?.cancel();
        return null;
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      const chunks: string[] = [];
      const maxBytes = 2 * 1024 * 1024;
      let remaining = maxBytes;
      try {
        while (remaining > 0) {
          const { value, done } = await reader.read();
          if (done) break;
          const chunk = decoder.decode(value.subarray(0, remaining), { stream: true });
          const tail = chunks.at(-1)?.slice(-8) || '';
          chunks.push(chunk);
          remaining -= value.byteLength;
          // Instagram's Open Graph fields are in the head. Leave embed captions in the body intact.
          if (headOnly && /<\/head\s*>/i.test(tail + chunk)) break;
        }
      } finally {
        await reader.cancel().catch(() => {});
      }
      chunks.push(decoder.decode());
      const html = chunks.join('');
      const headEnd = headOnly ? html.search(/<\/head\s*>/i) : -1;
      return { html: headEnd >= 0 ? html.slice(0, headEnd) : html, url };
    }
    return null;
  }

  /**
   * Main entry point to extract metadata & best cover image
   */
  static async extract(
    targetUrl: string,
    sharedText?: string | null,
    providedImageUrl?: string | null,
    options?: { fastInstagram?: boolean }
  ): Promise<EnrichedMetadata> {
    const platform = PlatformService.detectPlatform(targetUrl);

    // 1. If an image was directly provided (e.g. from Android Share intent or attachment)
    if (providedImageUrl && isValidHttpUrl(providedImageUrl)) {
      return {
        title: null,
        description: sharedText || null,
        thumbnail_url: providedImageUrl,
        cover_source: 'user_shared',
        cover_status: 'ready',
        author_name: null,
        extracted_text: sharedText || null,
        platform
      };
    }

    // 2. Platform-specific resolvers
    if (platform === 'youtube') {
      const ytResult = await this.resolveYouTube(targetUrl, sharedText);
      if (ytResult) return { ...ytResult, platform };
    }

    if (platform === 'instagram') {
      const igResult = await this.resolveInstagram(targetUrl, sharedText, options?.fastInstagram);
      if (igResult) return { ...igResult, platform };
    }

    if (platform === 'x') {
      const xResult = await this.resolveX(targetUrl);
      if (xResult) return { ...xResult, platform };
    }

    // 3. General web metadata resolution
    const generalResult = await this.resolveGeneric(targetUrl);
    return { ...generalResult, platform };
  }

  /**
   * Resolves YouTube videos via oEmbed & fast HTML metadata (title, first 500-800 chars of description, keywords).
   * Fast, lightweight: NO full video transcripts, NO audio extraction, NO video downloading.
   */
  private static async resolveYouTube(
    url: string,
    sharedText?: string | null
  ): Promise<EnrichedMetadata | null> {
    const videoId = PlatformService.extractYouTubeVideoId(url);
    if (!videoId) return null;

    let title: string | null = null;
    let author: string | null = null;
    let description: string | null = null;
    let keywords: string | null = null;
    let thumbnailUrl: string | null = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

    // 1. Fast oEmbed retrieval for official title and creator/channel name
    try {
      const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`;
      const res = await fetch(oembedUrl, {
        headers: { 'User-Agent': this.BROWSER_UA },
        signal: AbortSignal.timeout(3000)
      });
      if (res.ok) {
        const data: any = await res.json();
        title = data.title || null;
        author = data.author_name || null;
        if (data.thumbnail_url) {
          thumbnailUrl = data.thumbnail_url;
        }
      }
    } catch {
      // Keep default thumbnail
    }

    // 2. Fast HTML meta tag extraction for description (first 500-800 chars) and keywords
    try {
      const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
      const pageRes = await fetch(watchUrl, {
        headers: {
          'User-Agent': this.BROWSER_UA,
          'Accept-Language': 'en-US,en;q=0.9'
        },
        signal: AbortSignal.timeout(3500)
      });
      if (pageRes.ok) {
        const html = await pageRes.text();
        const $ = cheerio.load(html);
        if (!title) {
          title = $('meta[name="title"]').attr('content') || $('meta[property="og:title"]').attr('content') || null;
        }
        const descMeta =
          $('meta[name="description"]').attr('content') ||
          $('meta[property="og:description"]').attr('content') ||
          $('meta[name="twitter:description"]').attr('content');
        if (descMeta && descMeta.trim()) {
          // Truncate to first 600 meaningful characters
          description = descMeta.trim().slice(0, 600);
        }
        const kwMeta = $('meta[name="keywords"]').attr('content');
        if (kwMeta && kwMeta.trim()) {
          keywords = kwMeta.trim().slice(0, 300);
        }
      }
    } catch {
      // Fast fallback to title / oembed
    }

    const textParts = [
      title ? `Video Title: ${title}` : null,
      author ? `Channel/Creator: ${author}` : null,
      description ? `Description: ${description}` : null,
      keywords ? `Keywords: ${keywords}` : null,
      sharedText ? `Shared Note: ${sharedText}` : null
    ].filter(Boolean);

    const fullExtractedText = textParts.join('\n\n') || null;

    return {
      title,
      description: description || sharedText || null,
      thumbnail_url: thumbnailUrl,
      cover_source: 'youtube_oembed',
      cover_status: 'ready',
      author_name: author,
      extracted_text: fullExtractedText,
      platform: 'youtube'
    };
  }

  /** Resolve public Instagram pages first, then their matching public embed. */
  private static async resolveInstagram(
    url: string,
    sharedText?: string | null,
    fast = false
  ): Promise<EnrichedMetadata> {
    const deadline = Date.now() + (fast ? 4600 : 7500);
    const instagramOnly = (candidate: string) => {
      const host = new URL(candidate).hostname;
      return host === 'instagram.com' || host.endsWith('.instagram.com')
        || host === 'instagr.am' || host === 'www.instagr.am';
    };
    const itemPath = (candidate: string) => {
      const match = new URL(candidate).pathname.match(/^\/(reels?|p|tv)\/([a-z0-9_-]+)(?:\/|$)/i);
      return match ? '/' + (match[1].toLowerCase() === 'reels' ? 'reel' : match[1].toLowerCase()) + '/' + match[2] + '/' : null;
    };
    const fetchPage = async (candidate: string, headOnly = false) => {
      const remaining = deadline - Date.now();
      if (remaining <= 0) return null;
      const signal = AbortSignal.timeout(Math.min(fast ? 2600 : 4000, remaining));
      return this.fetchPublicHtml(candidate, signal, instagramOnly, headOnly).catch(() => null);
    };
    const clean = (text?: string | null) => {
      const value = text?.replace(/\s+/g, ' ').trim();
      return value && !/^(?:instagram|log in|login|sign up|page not found|content unavailable)(?:[.!]?| \| Instagram)$/i.test(value)
        ? value.slice(0, 1000) : null;
    };
    const media = (candidate?: string | null) => {
      if (!candidate) return null;
      try {
        const image = new URL(candidate, 'https://www.instagram.com/');
        if (image.protocol !== 'https:' || image.username || image.password) return null;
        if (!/(^|\.)(cdninstagram\.com|fbcdn\.net)$/i.test(image.hostname)) return null;
        if (/\/(?:rsrc\.php|favicon)|profile_pic/i.test(image.pathname)) return null;
        return image.href;
      } catch {
        return null;
      }
    };

    let path = itemPath(url);
    const direct = await fetchPage(path ? 'https://www.instagram.com' + path : url, true);
    path ??= direct ? itemPath(direct.url) : null;
    let title: string | null = null;
    let description: string | null = null;
    let thumbnailUrl: string | null = null;
    let coverSource: string | null = null;
    let author: string | null = null;

    const readPublicPage = (page: { html: string; url: string } | null, embedded: boolean) => {
      if (!page || !itemPath(page.url)) return;
      const $ = cheerio.load(page.html);
      const meta = (key: string) =>
        $('meta[property="' + key + '"], meta[name="' + key + '"]').first().attr('content');
      const caption = embedded ? $('.Caption, [class*="Caption"]').first().text() : null;
      const ogTitle = clean(meta('og:title'));
      const embeddedImage = embedded
        ? $('img.EmbeddedMediaImage, img[class*="EmbeddedMediaImage"]').first()
        : null;
      const image = [
        embeddedImage?.attr('src'), embeddedImage?.attr('data-src'),
        meta('og:image:secure_url'), meta('og:image'), meta('twitter:image')
      ].map(media).find(Boolean);
      if (!thumbnailUrl && image) {
        thumbnailUrl = image;
        coverSource = embedded ? 'instagram_embed' : 'instagram_opengraph';
      }
      // Prefer the actual caption over engagement counters and truncated Open Graph copy.
      description = clean(caption) || description || clean(meta('og:description')) || clean(meta('twitter:description'));
      title ??= clean(caption)?.slice(0, 100) || ogTitle;
      author ??= clean($('.UsernameText').first().text()) || ogTitle?.match(/@([\w.]+)/)?.[1] || null;
    };

    readPublicPage(direct, false);
    if (path && (!thumbnailUrl || !description)) {
      readPublicPage(await fetchPage('https://www.instagram.com' + path + 'embed/captioned/'), true);
    }

    const note = clean(sharedText?.replace(/https?:\/\/\S+/gi, ''));
    description ??= note;
    title ??= note?.slice(0, 100) || null;

    return {
      title,
      description,
      thumbnail_url: thumbnailUrl,
      cover_source: coverSource,
      cover_status: thumbnailUrl ? 'ready' : 'failed',
      author_name: author,
      extracted_text: description || title,
      platform: 'instagram'
    };
  }

  /**
   * Resolves X / Twitter posts via Syndication CDN, FxTwitter API and oEmbed
   */
  private static async resolveX(url: string): Promise<EnrichedMetadata | null> {
    const match = url.match(/status\/(\d+)/i);
    const statusId = match ? match[1] : null;

    let title: string | null = null;
    let description: string | null = null;
    let actualMediaUrl: string | null = null;
    let profileImageUrl: string | null = null;
    let author: string | null = null;

    if (statusId) {
      // 1. Method A: Twitter Syndication CDN with mathematical token (No auth required)
      try {
        const token = (parseFloat(statusId) / 1e15 * Math.PI).toString(36);
        const syndicationUrl = `https://cdn.syndication.twimg.com/tweet-result?id=${statusId}&token=${token}`;
        const res = await fetch(syndicationUrl, {
          headers: {
            'User-Agent': this.BROWSER_UA,
            Accept: 'application/json'
          },
          signal: AbortSignal.timeout(4000)
        });

        if (res.ok) {
          const data: any = await res.json();
          description = data.text || null;
          author = data.user?.name ? `${data.user.name} (@${data.user.screen_name || ''})` : null;
          if (description) {
            title = description.slice(0, 100);
          }

          // Author profile picture (convert to high-res 400x400)
          if (data.user?.profile_image_url_https) {
            profileImageUrl = data.user.profile_image_url_https.replace('_normal.', '_400x400.');
          }

          // Check for actual tweet media (photos, video poster, or large summary card)
          if (Array.isArray(data.photos) && data.photos.length > 0 && data.photos[0].url) {
            actualMediaUrl = data.photos[0].url;
          } else if (Array.isArray(data.mediaDetails) && data.mediaDetails.length > 0 && data.mediaDetails[0].media_url_https) {
            actualMediaUrl = data.mediaDetails[0].media_url_https;
          } else if (data.video?.poster) {
            actualMediaUrl = data.video.poster;
          } else if (data.card?.binding_values) {
            const bv = data.card.binding_values;
            actualMediaUrl =
              bv.photo_image_full_size_large?.image_value?.url ||
              bv.thumbnail_image_large?.image_value?.url ||
              bv.thumbnail_image_original?.image_value?.url ||
              bv.photo_image_full_size?.image_value?.url ||
              null;
          }
        }
      } catch {
        // Fallback to FxTwitter
      }

      // 2. Method B: FxTwitter API fallback
      if ((!actualMediaUrl && !profileImageUrl) || !description) {
        try {
          const fxtwitterUrl = `https://api.fxtwitter.com/status/${statusId}`;
          const fxRes = await fetch(fxtwitterUrl, {
            headers: { 'User-Agent': this.BROWSER_UA },
            signal: AbortSignal.timeout(4000)
          });
          if (fxRes.ok) {
            const fxData: any = await fxRes.json();
            if (fxData.tweet) {
              if (!description) description = fxData.tweet.text || null;
              if (!author && fxData.tweet.author) author = fxData.tweet.author.name || null;
              if (!title && description) title = description.slice(0, 100);

              if (!profileImageUrl && fxData.tweet.author?.avatar_url) {
                profileImageUrl = fxData.tweet.author.avatar_url;
              }

              if (!actualMediaUrl) {
                const media = fxData.tweet.media;
                actualMediaUrl =
                  media?.photos?.[0]?.url ||
                  media?.videos?.[0]?.thumbnail_url ||
                  media?.mosaic?.url ||
                  null;
              }
            }
          }
        } catch {
          // Fallback to publish oembed
        }
      }

      // 3. Method C: Official twitter publish oEmbed fallback
      if (!description || !author) {
        try {
          const oembedUrl = `https://publish.twitter.com/oembed?url=${encodeURIComponent(url)}`;
          const res = await fetch(oembedUrl, {
            headers: { 'User-Agent': this.BROWSER_UA },
            signal: AbortSignal.timeout(3000)
          });
          if (res.ok) {
            const data: any = await res.json();
            if (data.author_name && !author) author = data.author_name;
            if (data.html && !description) {
              const $ = cheerio.load(data.html);
              const text = $('p').first().text().trim();
              if (text) {
                description = text;
                if (!title) title = text.slice(0, 100);
              }
            }
          }
        } catch {}
      }
    }

    // Filter out generic default placeholder avatars
    if (profileImageUrl && (profileImageUrl.includes('default_profile') || profileImageUrl.includes('default-og'))) {
      profileImageUrl = null;
    }

    // Image selection priority:
    // 1. Actual tweet media image
    // 2. Author profile picture as fallback
    // 3. Existing neutral X fallback (null)
    let selectedImage: string | null = null;
    let coverSource: string | null = null;

    if (actualMediaUrl && !actualMediaUrl.includes('profile_images')) {
      selectedImage = actualMediaUrl;
      coverSource = 'x_media';
    } else if (profileImageUrl) {
      selectedImage = profileImageUrl;
      coverSource = 'x_profile';
    }

    const fullExtractedText = [
      author ? `Tweet by ${author}` : null,
      description
    ].filter(Boolean).join('\n\n') || title;

    return {
      title,
      description,
      thumbnail_url: selectedImage,
      cover_source: coverSource,
      cover_status: selectedImage ? 'ready' : 'failed',
      author_name: author,
      extracted_text: fullExtractedText,
      platform: 'x'
    };
  }

  /**
   * Generic Open Graph & HTML meta scraper
   */
  private static async resolveGeneric(url: string): Promise<EnrichedMetadata> {
    if (!isValidHttpUrl(url) || !isSafePublicUrl(url)) {
      return {
        title: null,
        description: null,
        thumbnail_url: null,
        cover_source: null,
        cover_status: 'failed',
        author_name: null,
        extracted_text: null,
        platform: 'website'
      };
    }

    try {
      const page = await this.fetchPublicHtml(url, AbortSignal.timeout(6000));
      if (!page) throw new Error('Public HTML unavailable');
      const $ = cheerio.load(page.html);

      const rawTitle =
        $('meta[property="og:title"]').attr('content')?.trim() ||
        $('meta[name="twitter:title"]').attr('content')?.trim() ||
        $('title').first().text().trim() ||
        null;

      const isUrl = (s?: string | null) => Boolean(s && (s.startsWith('http://') || s.startsWith('https://')));
      const title = rawTitle && !isUrl(rawTitle) ? rawTitle : null;

      const description =
        $('meta[property="og:description"]').attr('content')?.trim() ||
        $('meta[name="twitter:description"]').attr('content')?.trim() ||
        $('meta[name="description"]').attr('content')?.trim() ||
        null;

      let thumbnail =
        $('meta[property="og:image"]').attr('content')?.trim() ||
        $('meta[name="twitter:image"]').attr('content')?.trim() ||
        null;

      // Filter out tiny or logo images
      if (thumbnail) {
        const candidate = new URL(thumbnail, page.url);
        thumbnail = isSafePublicUrl(candidate.href) && !candidate.username && !candidate.password
          && !candidate.pathname.includes('favicon') && !candidate.pathname.endsWith('.ico') ? candidate.href : null;
      }

      const author =
        $('meta[name="author"]').attr('content')?.trim() ||
        $('meta[property="article:author"]').attr('content')?.trim() ||
        null;

      const paragraphs: string[] = [];
      $('article p, main p, body p').slice(0, 3).each((_, el) => {
        const text = $(el).text().trim();
        if (text.length > 20) paragraphs.push(text);
      });
      const extractedText = paragraphs.join('\n\n') || description || title || null;

      return {
        title,
        description,
        thumbnail_url: thumbnail,
        cover_source: thumbnail ? 'opengraph' : null,
        cover_status: thumbnail ? 'ready' : 'failed',
        author_name: author,
        extracted_text: extractedText,
        platform: 'website'
      };
    } catch {
      return {
        title: null,
        description: null,
        thumbnail_url: null,
        cover_source: null,
        cover_status: 'failed',
        author_name: null,
        extracted_text: null,
        platform: 'website'
      };
    }
  }
}
