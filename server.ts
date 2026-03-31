import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import Parser from "rss-parser";
import axios from "axios";
import * as cheerio from "cheerio";
import cors from "cors";

async function startServer() {
  const app = express();
  const PORT = 3000;
  const parser = new Parser();

  app.use(cors({
    origin: '*',
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization']
  }));
  app.use(express.json({ limit: '50mb' }));

  // API Route to fetch and parse RSS
  app.get("/api/fetch-digest", async (req, res) => {
    const { type } = req.query; // 'morning' or 'evening'
    
      const feeds = [
        { url: "https://www.kommersant.ru/rss/news.xml", source: "Коммерсантъ" },
        { url: "https://www.interfax.ru/rss.asp", source: "Интерфакс" },
        { url: "https://lenta.ru/rss/news", source: "Лента.ру" },
        { url: "https://www.forbes.ru/newrss.xml", source: "Forbes" },
        { url: "https://habr.com/ru/rss/articles/", source: "Habr" },
        { url: "http://feeds.bbci.co.uk/news/world/rss.xml", source: "BBC World" }
      ];

    try {
      const results: any[] = [];
      
      // Fetch all feeds in parallel with individual timeouts
      const feedPromises = feeds.map(async (feed) => {
        try {
          // 10 second timeout for RSS fetch
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 10000);
          
          const response = await axios.get(feed.url, { 
            signal: controller.signal,
            timeout: 10000 
          });
          clearTimeout(timeoutId);
          
          const parsedFeed = await parser.parseString(response.data);
          const items = parsedFeed.items.slice(0, 6);
          
          const processedItems = await Promise.all(items.map(async (item) => {
            let fullText = item.contentSnippet || item.content || "";
            let imageUrl = "";
            let bodyImages: string[] = [];

            // Scraping full text and image with a strict 7s timeout per article
            if (item.link) {
              try {
                const articleRes = await axios.get(item.link, { 
                  timeout: 7000,
                  headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
                  }
                });
                const $ = cheerio.load(articleRes.data);
                
                const imgSelectors = [
                  'meta[property="og:image"]', 
                  'meta[name="twitter:image"]', 
                  'article img', 
                  '.article__image img', 
                  '.article-body img',
                  '.js-mediator-article img'
                ];
                for (const sel of imgSelectors) {
                  imageUrl = sel.startsWith('meta') ? ($(sel).attr('content') || "") : ($(sel).attr('src') || "");
                  if (imageUrl && imageUrl.startsWith('http')) break;
                }

                const sourceSelectors = [
                  // Lenta.ru
                  '.js-topic__text', '.topic-body__content',
                  // Interfax
                  '.articleBody', '.text',
                  // General
                  'article', 'main', '.post__text', '.entry-content'
                ];
                
                let extracted = "";
                for (const selector of sourceSelectors) {
                  const container = $(selector);
                  if (container.length) {
                    // Extract images from body
                    container.find('img').each((_, img) => {
                      const src = $(img).attr('src') || $(img).attr('data-src');
                      if (src && src.startsWith('http')) bodyImages.push(src);
                    });

                    // Remove unwanted elements
                    container.find('script, style, .read-also, .topic-body__banner, .topic-body__title, .topic-body__info, .article__announce, .article__inline-item, .social-buttons, .tags, .comments, .related, .promo, .article__tags, .article__author, .article__socials, .rbc-hotel-booking').remove();
                    
                    let paragraphs = container.find('p').map((_, p) => $(p).text().trim()).get();
                    
                    // If no paragraphs, try to get direct text nodes
                    if (paragraphs.length === 0) {
                      paragraphs = container.contents().map((_, node) => {
                        const $node = $(node);
                        if (node.type === 'text') return $node.text().trim();
                        if ($node.is('div, span')) return $node.text().trim();
                        return '';
                      }).get();
                    }

                    const filtered = paragraphs.filter(p => 
                      p.length > 30 && 
                      !p.includes('Фото:') && 
                      !p.includes('Читайте также') && 
                      !p.includes('Материалы по теме') &&
                      !p.includes('Подпишитесь на') &&
                      !p.startsWith('Теги:')
                    );
                    
                    if (filtered.length > 0) {
                      extracted = filtered.join('\n\n');
                      if (extracted.length > 500) break;
                    }
                  }
                }
                
                if (!extracted || extracted.length < 300) {
                   const fallback = $('article').first();
                   if (fallback.length) {
                     fallback.find('script, style, nav, footer, header').remove();
                     extracted = fallback.text().replace(/\s+/g, ' ').trim();
                   }
                }

                if (extracted.length > fullText.length) fullText = extracted;

                // Word count check for Habr in evening digest
                if (feed.source === 'Habr' && type === 'evening') {
                  const words = fullText.split(/\s+/).length;
                  if (words > 2000) {
                    fullText = fullText.split(/\s+/).slice(0, 2000).join(' ') + '... [Текст обрезан: слишком длинный лонгрид]';
                  }
                }
              } catch (e) {
                // Ignore scraping errors
              }
            }

            return {
              title: item.title,
              link: item.link,
              pubDate: item.pubDate,
              content: fullText,
              source: feed.source,
              id: item.guid || item.link,
              image: imageUrl,
              bodyImages: bodyImages.slice(0, 5) // Limit to first 5 images
            };
          }));
          return processedItems;
        } catch (e) {
          console.error(`Failed to fetch ${feed.source}:`, e.message);
          return [];
        }
      });

      const feedResults = await Promise.all(feedPromises);
      feedResults.forEach(items => results.push(...items));

      // Entertainment Section
      const entertainment: any[] = [];
      try {
        // 1. Comic (xkcd)
        const xkcdRes = await parser.parseURL("https://xkcd.com/rss.xml");
        const latestComic = xkcdRes.items[0];
        const $ = cheerio.load(latestComic.content || "");
        const comicImg = $('img').attr('src');
        if (comicImg) {
          entertainment.push({
            id: 'ent-comic',
            type: 'comic',
            title: 'Комикс дня: ' + latestComic.title,
            image: comicImg,
            content: latestComic.contentSnippet || latestComic.title,
            source: 'xkcd',
            pubDate: new Date().toISOString()
          });
        }

        // 2. Quote
        entertainment.push({
          id: 'ent-quote',
          type: 'quote',
          title: 'Цитата дня',
          content: "«Чтение — это один из способов, с помощью которых мы можем расширить свой кругозор и понять мир лучше». — Альберт Эйнштейн",
          source: 'The Caspian Times',
          pubDate: new Date().toISOString()
        });

        // 3. Fun Fact
        entertainment.push({
          id: 'ent-fact',
          type: 'fact',
          title: 'Интересный факт',
          content: "В среднем человек проводит около 6 месяцев своей жизни, ожидая зеленого сигнала светофора.",
          source: 'The Caspian Times',
          pubDate: new Date().toISOString()
        });
      } catch (e) {
        console.error("Failed to fetch entertainment", e);
      }

      // Sort by date
      results.sort((a, b) => new Date(b.pubDate).getTime() - new Date(a.pubDate).getTime());

      // Filter based on morning/evening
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

      res.json({ digest, entertainment, timestamp: new Date().toISOString() });
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch feeds" });
    }
  });

  // Proxy for images to avoid CORS and allow base64 conversion on client
  app.get("/api/proxy-image", async (req, res) => {
    const { url } = req.query;
    if (!url || typeof url !== 'string') return res.status(400).send("URL required");
    try {
      const response = await axios.get(url, { 
        responseType: 'arraybuffer',
        timeout: 10000,
        maxRedirects: 5,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
        }
      });
      const contentType = response.headers['content-type'];
      res.set('Content-Type', contentType);
      res.send(response.data);
    } catch (error) {
      console.error(`Failed to proxy image ${url}:`, error.message);
      res.status(500).send("Failed to fetch image");
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
