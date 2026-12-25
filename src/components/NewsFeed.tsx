"use client";

import { useEffect, useState } from "react";
import { ExternalLink, Newspaper } from "lucide-react";
import type { NewsArticle } from "@/types/database";

export function NewsFeed({ compact = false }: { compact?: boolean }) {
  const [articles, setArticles] = useState<NewsArticle[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/news")
      .then((r) => r.json())
      .then((d) => {
        setArticles(Array.isArray(d.articles) ? d.articles : []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  return (
    <section className="bg-white border-t border-slate-200 py-6 px-4">
      <div className="max-w-7xl mx-auto">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Newspaper className="w-5 h-5 text-emerald-700" />
            <h2 className="text-lg font-bold text-slate-900">
              News of His Holiness
            </h2>
          </div>
          <a
            href="https://www.thedawoodibohras.com/category/news-of-his-holiness/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-medium text-emerald-700 hover:text-emerald-900 flex items-center gap-1"
          >
            <span>View All on thedawoodibohras.com</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-28 rounded-lg bg-slate-100 animate-pulse border border-slate-200"
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {articles.slice(0, 10).map((article) => (
              <a
                key={article.url}
                href={article.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group block rounded-xl border border-slate-200 bg-slate-50/50 hover:bg-emerald-50/40 hover:border-emerald-300 p-4 transition-all"
              >
                <div className="text-[11px] font-medium text-amber-700 mb-1">
                  {article.date}
                </div>
                <h3 className="font-semibold text-sm text-slate-900 group-hover:text-emerald-800 line-clamp-2">
                  {article.title}
                </h3>
                <p className="text-xs text-slate-600 mt-1.5 line-clamp-2">
                  {article.excerpt}
                </p>
                <div className="mt-2 text-[11px] font-semibold text-emerald-700 group-hover:underline flex items-center gap-1">
                  <span>Read full article</span>
                  <ExternalLink className="w-3 h-3" />
                </div>
              </a>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
