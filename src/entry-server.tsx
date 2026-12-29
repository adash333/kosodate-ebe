// entry-server.tsx — ビルド時プリレンダリング用のSSRエントリ。
// 各ルートを react-dom/server で静的HTMLに変換し、ページ別の <title>/meta も返す。
// scripts/prerender.mjs から呼ばれる。クライアント側(main.tsx)は通常どおり描画する。
import { renderToString } from 'react-dom/server';
import App from './App';
import { articles, isPublished } from './articles';
import { terms } from './glossary';
import { adviceData } from './data';
import { VIDEO_PAGE_SIZE } from './components/VideoList';
import { getConsultPages } from './components/Consult';
import { siteAuthor } from './author';

const SITE = '子育てエビデンス相談室';
const ORIGIN = 'https://5micro.net';

/** description 用に本文を詰める（長すぎは ~120 字で切る）。 */
function clip(s: string, n = 120): string {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1) + '…' : t;
}

export interface PageMeta {
  path: string;
  title: string;
  description: string;
  /** 記事ページ用 Article 構造化データ（任意） */
  jsonLd?: string;
  /** true なら robots noindex を付与し、sitemap.xml からも除外する */
  noindex?: boolean;
  /** true なら AdSense のスクリプトを出力しない（本文のない画面・運営情報・法務ページ） */
  noAds?: boolean;
  /** OGP画像（未指定ならサイト既定の /ogp.png が使われる） */
  ogImage?: { src: string; width: number; height: number };
}

/** プリレンダリング対象の全ルートとメタ情報。公開済み記事・全用語・固定ページを含む。 */
export function getRoutes(): PageMeta[] {
  const base: PageMeta[] = [
    {
      path: '/',
      title: `${SITE}｜論文（エビデンス）に基づく子育てアドバイス`,
      description:
        '子育ての悩みを選ぶだけ。論文（エビデンス）に基づく一言アドバイスと、次の一歩、解説動画・出典をやさしくお届けします。',
      jsonLd: JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        name: SITE,
        url: `${ORIGIN}/`,
        description:
          '子育ての悩みを選ぶだけ。論文（エビデンス）に基づく一言アドバイスをお届けする情報サイト。',
        publisher: { '@type': 'Organization', name: '合同会社5マイクロ' },
      }),
    },
    {
      path: '/articles',
      title: `読み物（エビデンス解説コラム）一覧｜${SITE}`,
      description:
        'ほめ方・睡眠・叱り方・きょうだい・スマホなど、子育ての悩みを研究（エビデンス）にもとづいて解説する読み物コラム一覧。',
    },
    {
      path: '/videos',
      title: `論文解説動画 一覧｜${SITE}`,
      description:
        '子育てに関わる論文を一本ずつ解説した動画の一覧。発達・教育・心理のエビデンスをやさしく紹介します。',
    },
    {
      path: '/glossary',
      title: `子育てエビデンス用語集｜${SITE}`,
      description:
        '実行機能・愛着・内発的動機づけ・レジリエンスなど、子育ての研究によく出る専門用語を、子育て世代向けにやさしく解説します。',
    },
    {
      path: '/company',
      noAds: true,
      title: `運営者情報｜${SITE}`,
      description: `${SITE}の運営者情報。`,
    },
    {
      path: '/contact',
      noAds: true,
      title: `お問い合わせ｜${SITE}`,
      description: `${SITE}および合同会社5マイクロへのお問い合わせフォーム。サイトの内容・ご感想・運営へのご連絡はこちらから。`,
    },
    {
      path: '/privacy',
      noAds: true,
      title: `プライバシーポリシー｜${SITE}`,
      description: `${SITE}のプライバシーポリシー。`,
    },
    {
      path: '/disclaimer',
      noAds: true,
      title: `免責事項｜${SITE}`,
      description: `${SITE}の免責事項。掲載内容は一般的な情報提供であり、医療・専門的助言に代わるものではありません。`,
    },
    {
      path: '/author',
      noAds: true,
      title: `執筆・監修者について｜${SITE}`,
      description:
        '当サイトの執筆・監修者（医師・医学博士）の経歴・資格・活動内容と、記事作成のポリシー（学術論文・公的ガイドラインを一次資料とし医師が確認・監修）をご紹介します。',
    },
    {
      path: '/search',
      noAds: true,
      title: `サイト内検索｜${SITE}`,
      description: '子育ての悩みのキーワードで、読み物・用語解説・論文解説動画をまとめて検索できます。',
      noindex: true,
    },
  ];

  const articlePages: PageMeta[] = articles
    .filter((a) => isPublished(a))
    .map((a) => ({
      path: `/articles/${a.slug}`,
      title: `${a.title}｜${SITE}`,
      description: clip(a.lead),
      ...(a.heroImage ? { ogImage: { src: a.heroImage.src, width: 1200, height: 675 } } : {}),
      jsonLd: JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline: a.title,
        description: clip(a.lead, 200),
        datePublished: a.posted,
        dateModified: a.updated,
        author: { '@type': 'Person', name: siteAuthor.name, jobTitle: siteAuthor.title, url: `${ORIGIN}/author/` },
        publisher: { '@type': 'Organization', name: SITE },
        mainEntityOfPage: `${ORIGIN}/articles/${a.slug}/`,
        ...(a.heroImage ? { image: `${ORIGIN}${a.heroImage.src}` } : {}),
      }),
    }));

  // 動画一覧の2ページ目以降（ページ送りを実URLにしたぶんをプリレンダリング対象へ）。
  const videoPageCount = Math.ceil(adviceData.items.length / VIDEO_PAGE_SIZE);
  const videoPages: PageMeta[] = Array.from({ length: Math.max(0, videoPageCount - 1) }, (_, i) => ({
    path: `/videos/page/${i + 2}`,
    title: `論文解説動画 一覧（${i + 2}/${videoPageCount}ページ目）｜${SITE}`,
    description: `子育てに関わる論文を一本ずつ解説した動画の一覧（${i + 2}ページ目）。発達・教育・心理のエビデンスをやさしく紹介します。`,
  }));

  const consultIndex: PageMeta = {
    path: '/consult',
    title: `悩み別ガイド 一覧｜${SITE}`,
    description:
      '勉強のやる気・叱り方・自己肯定感・睡眠・スマホなど、子育てのよくある悩み32テーマについて、研究（エビデンス）からわかっていることを整理した悩み別ガイドの一覧。',
  };
  const consultPages: PageMeta[] = getConsultPages().map((c) => ({
    path: `/consult/${c.id}`,
    title: `${c.label}｜${c.categoryLabel}のエビデンス｜${SITE}`,
    description: clip(c.lead),
  }));

  const termPages: PageMeta[] = terms.map((t) => ({
    path: `/glossary/${t.slug}`,
    title: `${t.term}とは？子育て視点でやさしく解説｜${SITE}`,
    description: clip(t.short),
    ...(t.heroImage ? { ogImage: { src: t.heroImage.src, width: 1200, height: 675 } } : {}),
    jsonLd: JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'DefinedTerm',
      name: t.term,
      description: clip(t.short, 200),
      url: `${ORIGIN}/glossary/${t.slug}/`,
      inDefinedTermSet: { '@type': 'DefinedTermSet', name: `${SITE} 用語解説`, url: `${ORIGIN}/glossary/` },
    }),
  }));

  return [...base, consultIndex, ...consultPages, ...videoPages, ...articlePages, ...termPages];
}

/**
 * ビルド時の内容検査。問題があれば説明文の配列を返す（prerender.mjs がビルドを失敗させる）。
 * - 読み物・用語解説の参考文献が検索結果へのリンクになっていないか（一次資料へ直接リンクする決まり）
 * - 読み物の参考文献の url が、執筆者ブログの論文解説（二次資料）になっていないか
 * - 関連用語の slug が用語解説に実在するか
 */
export function contentProblems(): string[] {
  const problems: string[] = [];
  const termSlugs = new Set(terms.map((t) => t.slug));
  const searchLink = /scholar\.google\.|google\.[a-z.]+\/search|bing\.com\/search|search\.yahoo\./;
  for (const a of articles) {
    for (const r of a.references) {
      if (!/^https?:\/\//.test(r.url)) problems.push(`${a.slug}: 参考文献のURLが不正です（${r.url}）`);
      if (searchLink.test(r.url)) problems.push(`${a.slug}: 参考文献が検索結果へのリンクです（${r.label}）`);
      if (r.commentaryUrl && (!/^https?:\/\//.test(r.commentaryUrl) || searchLink.test(r.commentaryUrl))) problems.push(`${a.slug}: 解説記事のURLが不正です（${r.commentaryUrl}）`);
      // 執筆者ブログの論文解説は commentaryUrl に置く（url は原典）。論文解説ではない体験記などは label を「執筆者ブログ：」で始める。
      if (/risan\.jpn\.org/.test(r.url) && !r.label.startsWith('執筆者ブログ')) problems.push(`${a.slug}: 参考文献の url が解説記事です。原典に直接リンクし、解説記事は commentaryUrl に入れてください（${r.label}）`);
    }
    for (const t of a.relatedTerms ?? []) {
      if (!termSlugs.has(t.slug)) problems.push(`${a.slug}: 関連用語 ${t.slug} が用語解説にありません`);
    }
  }
  for (const t of terms) {
    for (const r of t.references) {
      if (!/^https?:\/\//.test(r.url)) problems.push(`用語 ${t.slug}: 参考文献のURLが不正です（${r.url}）`);
      if (searchLink.test(r.url)) problems.push(`用語 ${t.slug}: 参考文献が検索結果へのリンクです（${r.label}）`);
    }
  }
  return problems;
}

/** 指定パスのページ本文HTMLを返す。 */
export function render(path: string): string {
  return renderToString(<App path={path} />);
}
