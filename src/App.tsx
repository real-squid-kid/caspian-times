/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { loadDigest, saveDigest, Digest, Article } from './storage';
import { BookOpen, Download, RefreshCw, ChevronLeft, ChevronRight, Home, Clock } from 'lucide-react';
import { format } from 'date-fns';
import { ru } from 'date-fns/locale';
import { fetchLocalDigest, convertImageToBase64 } from './services/newsService';

type View = 'home' | 'reading' | 'article';

export default function App() {
  const [view, setView] = useState<View>('home');
  const [digest, setDigest] = useState<Digest | null>(null);
  const [selectedArticle, setSelectedArticle] = useState<Article | null>(null);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const init = async () => {
      const saved = await loadDigest();
      if (saved) {
        // Clear if not from today
        const savedDate = new Date(saved.date).toDateString();
        const today = new Date().toDateString();
        if (savedDate !== today) {
          await saveDigest(null as any);
          setDigest(null);
        } else {
          setDigest(saved);
        }
      }
    };
    init();
  }, []);

  const prepareDigest = async (type: 'morning' | 'evening') => {
    setLoading(true);
    setProgress(0);
    setStatusMessage('Подключение к серверам новостей...');
    setError(null);
    
    try {
      // Step 1: Fetch RSS and Scrape (Client-side)
      const data = await fetchLocalDigest(type);
      
      if (!data.digest || data.digest.length === 0) {
        throw new Error('Не удалось найти свежих новостей');
      }

      setProgress(30);
      setStatusMessage(`Найдено ${data.digest.length} статей. Загружаем изображения...`);
      
      // Step 2: Fetch and convert images to base64 for offline storage
      const totalArticles = data.digest.length;
      
      const articlesWithImages = await Promise.all(data.digest.map(async (article: Article, i: number) => {
        let updatedArticle = { ...article };

        // Main Image
        if (article.image && article.image.startsWith('http')) {
          const base64 = await convertImageToBase64(article.image);
          if (base64) updatedArticle.image = base64;
        }

        // Body Images
        if (article.bodyImages && article.bodyImages.length > 0) {
          const base64BodyImages = await Promise.all(article.bodyImages.map(async (bodyImgUrl) => {
            if (bodyImgUrl.startsWith('http')) {
              return await convertImageToBase64(bodyImgUrl);
            }
            return bodyImgUrl;
          }));
          updatedArticle.bodyImages = base64BodyImages.filter(img => img !== null) as string[];
        }

        // Update progress roughly
        const currentProgress = 30 + Math.floor(((i + 1) / totalArticles) * 60);
        if (currentProgress > progress) {
          setProgress(currentProgress);
          setStatusMessage(`Обработка: ${article.source} — ${article.title.slice(0, 30)}...`);
        }

        return updatedArticle;
      }));

      setProgress(95);
      setStatusMessage('Сохранение дайджеста в память устройства...');

      // Process entertainment images (if any)
      const entWithImages = await Promise.all((data.entertainment || []).map(async (item: Article) => {
        if (item.image && item.image.startsWith('http')) {
          const base64 = await convertImageToBase64(item.image);
          if (base64) return { ...item, image: base64 };
        }
        return item;
      }));

      const newDigest: Digest = {
        type,
        date: new Date().toISOString(),
        articles: articlesWithImages,
        entertainment: entWithImages as Article[]
      };
      
      await saveDigest(newDigest);
      setDigest(newDigest);
      setProgress(100);
      setStatusMessage('Готово!');
      
      // Small delay to show 100% before closing
      setTimeout(() => setLoading(false), 1000);
      
    } catch (err) {
      console.error(err);
      setError(err instanceof Error ? err.message : 'Произошла непредвиденная ошибка');
      setLoading(false);
    }
  };

  const handleRead = () => {
    if (digest) {
      setView('reading');
    }
  };

  const openArticle = (article: Article) => {
    setSelectedArticle(article);
    setView('article');
    window.scrollTo(0, 0);
  };

  const nextArticle = () => {
    if (!digest || !selectedArticle) return;
    const allItems = [...digest.articles, ...(digest.entertainment || [])];
    const idx = allItems.findIndex(a => a.id === selectedArticle.id);
    if (idx < allItems.length - 1) {
      setSelectedArticle(allItems[idx + 1]);
      window.scrollTo(0, 0);
    }
  };

  const prevArticle = () => {
    if (!digest || !selectedArticle) return;
    const allItems = [...digest.articles, ...(digest.entertainment || [])];
    const idx = allItems.findIndex(a => a.id === selectedArticle.id);
    if (idx > 0) {
      setSelectedArticle(allItems[idx - 1]);
      window.scrollTo(0, 0);
    }
  };

  const goBack = () => {
    if (view === 'article') setView('reading');
    else if (view === 'reading') setView('home');
  };

  // E-ink friendly styles: high contrast, no animations
  const containerClass = "min-h-screen bg-white text-black font-serif selection:bg-black selection:text-white";
  const buttonClass = "border-2 border-black px-6 py-4 text-xl font-bold active:bg-black active:text-white transition-none flex items-center justify-center gap-3 w-full max-w-md";

  if (view === 'home') {
    return (
      <div className={containerClass}>
        <header className="border-b-4 border-black p-6">
          <h1 className="text-4xl font-black uppercase tracking-tighter">The Caspian Times</h1>
          <p className="text-sm font-bold mt-1">{format(new Date(), 'EEEE, d MMMM yyyy', { locale: ru })}</p>
        </header>

        <main className="p-8 flex flex-col items-center gap-8 mt-12">
          {loading ? (
            <div className="flex flex-col items-center gap-6 w-full max-w-md">
              <div className="w-full h-8 border-4 border-black relative overflow-hidden">
                <div 
                  className="h-full bg-black transition-all duration-300" 
                  style={{ width: `${progress}%` }}
                />
              </div>
              <div className="text-center space-y-2">
                <p className="text-2xl font-black">{progress}%</p>
                <p className="text-lg font-bold leading-tight">{statusMessage}</p>
                <p className="text-sm text-gray-600 italic">Пожалуйста, не закрывайте приложение</p>
              </div>
            </div>
          ) : (
            <>
              <div className="w-full max-w-md space-y-6">
                <button 
                  onClick={() => prepareDigest('morning')}
                  className={buttonClass}
                >
                  <Download className="w-6 h-6" />
                  Подготовить утренний дайджест
                </button>

                <button 
                  onClick={() => prepareDigest('evening')}
                  className={buttonClass}
                >
                  <Download className="w-6 h-6" />
                  Подготовить вечерний дайджест
                </button>
              </div>

              {digest && (
                <div className="mt-12 w-full max-w-md border-t-2 border-black pt-8">
                  <p className="text-center mb-4 font-bold text-lg">
                    Готов {digest.type === 'morning' ? 'утренний' : 'вечерний'} дайджест от {format(new Date(digest.date), 'HH:mm')}
                  </p>
                  <button 
                    onClick={handleRead}
                    className={`${buttonClass} bg-black text-white`}
                  >
                    <BookOpen className="w-6 h-6" />
                    Читать дайджест
                  </button>
                </div>
              )}

              {error && (
                <div className="p-4 border-2 border-dashed border-black text-center max-w-md">
                  <p className="font-bold">{error}</p>
                </div>
              )}
            </>
          )}
        </main>
      </div>
    );
  }

  if (view === 'reading' && digest) {
    return (
      <div className={containerClass}>
        <header className="sticky top-0 bg-white border-b-2 border-black p-4 flex items-center justify-between z-10">
          <button onClick={goBack} className="p-2 border border-black">
            <ChevronLeft className="w-6 h-6" />
          </button>
          <h2 className="font-bold uppercase text-sm tracking-widest">
            {digest.type === 'morning' ? 'Утренний' : 'Вечерний'} выпуск
          </h2>
          <div className="w-10" />
        </header>

        <main className="p-4 space-y-8">
          {digest.articles.map((article) => (
            <article 
              key={article.id} 
              className="border-b border-gray-300 pb-6 last:border-0"
              onClick={() => openArticle(article)}
            >
              <div className="flex justify-between items-start mb-2">
                <span className="text-xs font-bold uppercase bg-black text-white px-1">{article.source}</span>
                <span className="text-xs text-gray-500">{format(new Date(article.pubDate), 'HH:mm')}</span>
              </div>
              <h3 className="text-2xl font-bold leading-tight mb-3 underline decoration-1 underline-offset-4">
                {article.title}
              </h3>
              <p className="text-gray-700 line-clamp-3 leading-relaxed">
                {article.content}
              </p>
            </article>
          ))}

          {digest.entertainment && digest.entertainment.length > 0 && (
            <div className="mt-12 pt-8 border-t-4 border-black">
              <h2 className="text-3xl font-black uppercase mb-8 text-center bg-black text-white py-2">Развлечения</h2>
              <div className="space-y-12">
                {digest.entertainment.map((item) => (
                  <article 
                    key={item.id} 
                    className="border-b-2 border-dashed border-gray-400 pb-8 last:border-0"
                    onClick={() => openArticle(item)}
                  >
                    <div className="flex justify-between items-start mb-4">
                      <span className="text-xs font-bold uppercase border border-black px-1">{item.source}</span>
                      <span className="text-xs font-bold uppercase tracking-widest text-gray-500">
                        {item.id.includes('comic') ? 'Комикс' : item.id.includes('quote') ? 'Цитата' : 'Факт'}
                      </span>
                    </div>
                    <h3 className="text-2xl font-bold leading-tight mb-4">{item.title}</h3>
                    {item.image && (
                      <img 
                        src={item.image} 
                        alt={item.title} 
                        className="w-full h-auto border-2 border-black mb-4 grayscale" 
                      />
                    )}
                    <p className="text-xl italic leading-relaxed">{item.content}</p>
                  </article>
                ))}
              </div>
            </div>
          )}
        </main>
      </div>
    );
  }

  if (view === 'article' && selectedArticle) {
    return (
      <div className={containerClass}>
        <header className="sticky top-0 bg-white border-b-2 border-black p-4 flex items-center justify-between z-10">
          <button onClick={goBack} className="p-2 border border-black">
            <ChevronLeft className="w-6 h-6" />
          </button>
          <span className="text-xs font-bold uppercase">{selectedArticle.source}</span>
          <button onClick={() => setView('home')} className="p-2 border border-black">
            <Home className="w-5 h-5" />
          </button>
        </header>

        <main className="p-6 max-w-2xl mx-auto">
          <div className="mb-6">
            <p className="text-sm text-gray-600 mb-2">
              {format(new Date(selectedArticle.pubDate), 'd MMMM yyyy, HH:mm', { locale: ru })}
            </p>
            <h1 className="text-3xl font-black leading-tight mb-6">
              {selectedArticle.title}
            </h1>
            {selectedArticle.image && (
              <img 
                src={selectedArticle.image} 
                alt={selectedArticle.title} 
                className="w-full h-auto border-2 border-black mb-6 grayscale"
                referrerPolicy="no-referrer"
              />
            )}
          </div>

          <div className="prose prose-lg max-w-none">
            {selectedArticle.content.split('\n\n').map((para, idx) => (
              <React.Fragment key={idx}>
                <p className="text-xl leading-relaxed mb-6 whitespace-pre-wrap">
                  {para}
                </p>
                {selectedArticle.bodyImages && selectedArticle.bodyImages[idx] && (
                  <img 
                    src={selectedArticle.bodyImages[idx]} 
                    alt={`Illustration ${idx + 1}`} 
                    className="w-full h-auto border-2 border-black mb-6 grayscale"
                    referrerPolicy="no-referrer"
                  />
                )}
              </React.Fragment>
            ))}
            {/* Render remaining images if any */}
            {selectedArticle.bodyImages && selectedArticle.bodyImages.length > selectedArticle.content.split('\n\n').length && (
              <div className="flex flex-col gap-6 mt-6">
                {selectedArticle.bodyImages.slice(selectedArticle.content.split('\n\n').length).map((img, idx) => (
                  <img 
                    key={`extra-${idx}`}
                    src={img} 
                    alt={`Extra Illustration ${idx + 1}`} 
                    className="w-full h-auto border-2 border-black grayscale"
                    referrerPolicy="no-referrer"
                  />
                ))}
              </div>
            )}
          </div>

          <div className="mt-12 pt-8 border-t-2 border-black flex flex-col gap-6">
            <div className="flex justify-between items-center">
              <button 
                onClick={prevArticle}
                disabled={!digest || [...digest.articles, ...(digest.entertainment || [])].findIndex(a => a.id === selectedArticle.id) === 0}
                className="border border-black px-4 py-2 disabled:opacity-30 flex items-center gap-2"
              >
                <ChevronLeft className="w-4 h-4" /> Назад
              </button>
              <button 
                onClick={nextArticle}
                disabled={!digest || [...digest.articles, ...(digest.entertainment || [])].findIndex(a => a.id === selectedArticle.id) === [...digest.articles, ...(digest.entertainment || [])].length - 1}
                className="border border-black px-4 py-2 disabled:opacity-30 flex items-center gap-2"
              >
                {[...digest.articles, ...(digest.entertainment || [])].findIndex(a => a.id === selectedArticle.id) === [...digest.articles, ...(digest.entertainment || [])].length - 1 
                  ? "На этом всё. Хорошего дня!" 
                  : <>Вперед <ChevronRight className="w-4 h-4" /></>}
              </button>
            </div>
            <div className="flex justify-between items-center">
              <p className="text-xs italic text-gray-500">Конец статьи</p>
              <button 
                onClick={goBack}
                className="text-sm font-bold border border-black px-4 py-2"
              >
                Вернуться к списку
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return null;
}
