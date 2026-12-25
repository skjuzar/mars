import { NextResponse } from "next/server";
import * as cheerio from "cheerio";
import type { NewsArticle } from "@/types/database";

export const dynamic = "force-dynamic";

const NEWS_URL = "https://www.thedawoodibohras.com/category/news-of-his-holiness/";
const WP_API_URL =
  "https://www.thedawoodibohras.com/wp-json/wp/v2/posts?categories=232&per_page=10";

function stripHtml(html: string): string {
  const $ = cheerio.load(html || "");
  return $.text().replace(/\s+/g, " ").trim();
}

export async function GET() {
  try {
    const res = await fetch(WP_API_URL, {
      headers: {
        Accept: "application/json",
        "User-Agent": "Mozilla/5.0",
      },
      next: { revalidate: 1800 },
    });

    if (!res.ok) {
      throw new Error(`News API failed with status ${res.status}`);
    }

    const posts = (await res.json()) as Array<{
      title?: { rendered?: string };
      link?: string;
      date?: string;
      excerpt?: { rendered?: string };
    }>;

    const articles: NewsArticle[] = (posts || [])
      .slice(0, 10)
      .map((post) => {
        const title = stripHtml(post.title?.rendered || "Community News");
        const url = post.link || NEWS_URL;
        const date = post.date
          ? new Date(post.date).toLocaleDateString("en-US", {
              year: "numeric",
              month: "short",
              day: "numeric",
            })
          : "Recent";
        const excerpt = stripHtml(post.excerpt?.rendered || "").slice(0, 160);
        return { title, url, date, excerpt };
      });

    return NextResponse.json({
      articles,
      sourceUrl: NEWS_URL,
      fetchedAt: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json({
      articles: [
        {
          title: "News of His Holiness — The Dawoodi Bohras",
          url: NEWS_URL,
          date: "Live Feed",
          excerpt:
            "Visit thedawoodibohras.com for the latest official community news and updates.",
        },
      ],
      sourceUrl: NEWS_URL,
      error: err instanceof Error ? err.message : "Unable to load live feed",
    });
  }
}
