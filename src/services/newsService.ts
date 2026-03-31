import { CapacitorHttp } from '@capacitor/core';
import { Article } from '../storage';

const FEEDS = [
  { url: "https://www.kommersant.ru/rss/news.xml", source: "Коммерсантъ" },
  { url: "https://www.interfax.ru/rss.asp", source: "Интерфакс" },
  { url: "https://lenta.ru/rss/news", source: "Лента.ру" },
  { url: "https://www.forbes.ru/newrss.xml", source: "Forbes" },
  { url: "https://habr.com/ru/rss/articles/", source: "Habr" },
  { url: "http://feeds.bbci.co.uk/news/world/rss.xml", source: "BBC World" }
];

async function fetchWithTimeout(url: string, timeoutMs: number = 10000) {
  const options = {
    url,
    connectTimeout: timeoutMs,
    readTimeout: timeoutMs,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
    }
  };
  return await CapacitorHttp.get(options);
}

function parseRSS(xmlString: string) {
  const domParser = new DOMParser();
  const xmlDoc = domParser.parseFromString(xmlString, "text/xml");
  const items = xmlDoc.querySelectorAll("item, entry");
  
  return Array.from(items).map(node => {
    const title = node.querySelector("title")?.textContent || "";
    const link = node.querySelector("link")?.getAttribute("href") || node.querySelector("link")?.textContent || "";
    const pubDate = node.querySelector("pubDate, published, updated")?.textContent || new Date().toISOString();
    const content = node.querySelector("description, content, summary")?.textContent || "";
    const guid = node.querySelector("guid, id")?.textContent || link;
    
    return { title, link, pubDate, content, guid };
  });
}

export async function fetchLocalDigest(type: 'morning' | 'evening') {
  const results: Article[] = [];
  
  const feedPromises = FEEDS.map(async (feed) => {
    try {
      const response = await fetchWithTimeout(feed.url);
      if (response.status !== 200) return [];
      
      const items = parseRSS(response.data).slice(0, 6);
      
      const processedItems = await Promise.all(items.map(async (item) => {
        let fullText = item.content || "";
        let imageUrl = "";
        let bodyImages: string[] = [];

        if (item.link) {
          try {
            const articleRes = await fetchWithTimeout(item.link, 7000);
            if (articleRes.status === 200) {
              const domParser = new DOMParser();
              const doc = domParser.parseFromString(articleRes.data, 'text/html');
              
              // Extract main image
              const ogImage = doc.querySelector('meta[property="og:image"]')?.getAttribute('content');
              const twitterImage = doc.querySelector('meta[name="twitter:image"]')?.getAttribute('content');
              imageUrl = ogImage || twitterImage || "";
              
              if (!imageUrl) {
                const firstImg = doc.querySelector('article img, .article__image img, .article-body img');
                imageUrl = firstImg?.getAttribute('src') || "";
              }
              
              if (imageUrl && !imageUrl.startsWith('http')) {
                try {
                  const urlObj = new URL(item.link);
                  imageUrl = urlObj.origin + (imageUrl.startsWith('/') ? '' : '/') + imageUrl;
                } catch (e) { /* ignore invalid URL */ }
              }

              // Extract text
              const selectors = ['.js-topic__text', '.topic-body__content', '.articleBody', '.text', 'article', 'main', '.post__text', '.entry-content'];
              let extracted = "";
              
              for (const sel of selectors) {
                const container = doc.querySelector(sel);
                if (container) {
                  // Body images
                  const imgs = container.querySelectorAll('img');
                  imgs.forEach(img => {
                    let src = img.getAttribute('src') || img.getAttribute('data-src');
                    if (src && src.startsWith('http')) bodyImages.push(src);
                  });

                  // Clean up
                  const unwanted = container.querySelectorAll('script, style, .read-also, .topic-body__banner, .topic-body__title, .topic-body__info, .article__announce, .article__inline-item, .social-buttons, .tags, .comments, .related, .promo');
                  unwanted.forEach(el => el.remove());

                  const paragraphs = Array.from(container.querySelectorAll('p'))
                    .map(p => p.textContent?.trim() || "")
                    .filter(p => p.length > 30 && !p.includes('Фото:'));
                  
                  if (paragraphs.length > 0) {
                    extracted = paragraphs.join('\n\n');
                    if (extracted.length > 500) break;
                  }
                }
              }

              if (extracted.length > fullText.length) fullText = extracted;

              // Habr evening trim
              if (feed.source === 'Habr' && type === 'evening') {
                const words = fullText.split(/\s+/).length;
                if (words > 2000) {
                  fullText = fullText.split(/\s+/).slice(0, 2000).join(' ') + '... [Текст обрезан]';
                }
              }
            }
          } catch (e) { /* ignore scraping errors */ }
        }

        return {
          title: item.title || "Без заголовка",
          link: item.link || "",
          pubDate: item.pubDate || new Date().toISOString(),
          content: fullText,
          source: feed.source,
          id: item.guid || item.link || Math.random().toString(),
          image: imageUrl,
          bodyImages: bodyImages.slice(0, 5)
        };
      }));
      return processedItems;
    } catch (e) {
      console.error(`Failed ${feed.source}:`, e);
      return [];
    }
  });

  const feedResults = await Promise.all(feedPromises);
  feedResults.forEach(items => results.push(...items));

  // Entertainment Section from real RSS
  const entertainment: Article[] = [];
  const ENT_FEEDS = [
    { url: "https://xkcd.com/rss.xml", source: "xkcd", type: "comic" },
    { url: "https://www.smbc-comics.com/rss.php", source: "SMBC", type: "comic" },
    { url: "https://www.brainyquote.com/link/quotebr.rss", source: "BrainyQuote", type: "quote" },
    { url: "https://www.mentalfloss.com/rss.xml", source: "Mental Floss", type: "fact" }
  ];

  const entPromises = ENT_FEEDS.map(async (feed) => {
    try {
      const response = await fetchWithTimeout(feed.url, 8000);
      if (response.status !== 200) return null;
      
      const items = parseRSS(response.data);
      if (items.length === 0) return null;

      // For comics we might want the latest, for quotes/facts just the first one
      const item = items[0];
      let content = item.content;
      let imageUrl = "";

      // Extract image from content if it's a comic
      if (feed.type === 'comic') {
        const domParser = new DOMParser();
        const doc = domParser.parseFromString(content, 'text/html');
        const img = doc.querySelector('img');
        imageUrl = img?.getAttribute('src') || "";
        
        // Clean up content for comics (remove the image tag text)
        content = doc.body.textContent?.trim() || item.title;
      }

      // Base64 conversion for images
      let finalImage = imageUrl;
      if (imageUrl && imageUrl.startsWith('http')) {
        const base64 = await convertImageToBase64(imageUrl);
        if (base64) finalImage = base64;
      }

      return {
        id: `ent-${feed.source}-${item.guid}`,
        title: feed.type === 'comic' ? `${feed.source}: ${item.title}` : item.title,
        content: content,
        source: feed.source,
        image: finalImage,
        pubDate: item.pubDate,
        link: item.link
      };
    } catch (e) {
      console.error(`Failed ent ${feed.source}:`, e);
      return null;
    }
  });

  const entResults = await Promise.all(entPromises);
  entResults.forEach(item => {
    if (item) entertainment.push(item);
  });

  results.sort((a, b) => new Date(b.pubDate).getTime() - new Date(a.pubDate).getTime());

  let digest = [];
  if (type === 'morning') {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    digest = results.filter(item => new Date(item.pubDate) > yesterday).slice(0, 20);
  } else {
    const analysis = results.filter(item => item.source === 'Habr' || item.source === 'BBC World' || item.source === 'Forbes');
    const rest = results.filter(item => !['Habr', 'BBC World', 'Forbes'].includes(item.source));
    digest = [...analysis, ...rest].slice(0, 20);
  }

  return { digest, entertainment, timestamp: new Date().toISOString() };
}

export async function convertImageToBase64(url: string): Promise<string | null> {
  try {
    const response = await CapacitorHttp.get({
      url,
      responseType: 'arraybuffer'
    });
    if (response.status === 200) {
      const contentType = response.headers['content-type'] || 'image/jpeg';
      return `data:${contentType};base64,${response.data}`;
    }
  } catch (e) {
    console.error('Image convert failed', url, e);
  }
  return null;
}
