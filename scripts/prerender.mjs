#!/usr/bin/env node
// prerender.mjs — クライアントビルド(dist/)とSSRビルド(dist-ssr/)を組み合わせ、
// 各ルートを「本文入りの静的HTML」として dist/<path>/index.html に書き出す。
// あわせてページ別の <title>/meta description/canonical/OGP/JSON-LD を付与し、
// dist/sitemap.xml を公開対象ルートで再生成する。
//
// 目的: SPAの「空の殻HTML・全ページ同一メタ」を解消し、クローラに中身を見せる。
// 使い方: vite build → vite build --ssr ... の後に node scripts/prerender.mjs

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// 公開日（publish）の判定を日本時間で行う。GitHub Actions の実行環境は UTC なので、
// 朝 6:15 JST（= 前日 21:15 UTC）の定期ビルドが、その日に公開日を迎えた記事を取りこぼさないようにする。
process.env.TZ = 'Asia/Tokyo';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const DIST = join(ROOT, 'dist');
const SSR_ENTRY = join(ROOT, 'dist-ssr', 'entry-server.js');
const ORIGIN = 'https://5micro.net';

const { getRoutes, render, contentProblems } = await import(pathToFileURL(SSR_ENTRY).href);

// 内容検査（検索結果へのリンクになっている参考文献など）。問題があればビルドを止める。
const problems = contentProblems();
if (problems.length > 0) {
  console.error('内容検査で問題が見つかりました:\n' + problems.map((p) => '  - ' + p).join('\n'));
  process.exit(1);
}

// テンプレートは vite が出力した dist/index.html。'/' ルートで上書きするため、
// 再実行時に前回の生成物を拾っても壊れないよう、注入済みの head ブロックと
// #root の中身を取り除いて素のテンプレートに正規化する（冪等化）。
let template = readFileSync(join(DIST, 'index.html'), 'utf8');
template = template
  .replace(/\s*<!--prerender:start-->[\s\S]*?<!--prerender:end-->/g, '')
  .replace(/(<div id="root">)[\s\S]*?(<\/div>)(\s*<script type="module")/, '$1$2$3');

const escAttr = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escText = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// 実際の配信URL（GitHub Pages はディレクトリ配信のため末尾スラッシュあり）に合わせる。
const canonicalUrl = (path) => ORIGIN + (path === '/' ? '/' : path + '/');

function headTags(meta) {
  const url = canonicalUrl(meta.path);
  // ページ固有のOGP画像（記事・用語のヒーロー画像）がなければサイト既定の画像を使う。
  const img = meta.ogImage ?? { src: '/ogp.png', width: 1200, height: 630 };
  const tags = [
    `<link rel="canonical" href="${escAttr(url)}" />`,
    `<meta property="og:type" content="${meta.path.startsWith('/articles/') ? 'article' : 'website'}" />`,
    `<meta property="og:title" content="${escAttr(meta.title)}" />`,
    `<meta property="og:description" content="${escAttr(meta.description)}" />`,
    `<meta property="og:url" content="${escAttr(url)}" />`,
    `<meta property="og:site_name" content="子育てエビデンス相談室" />`,
    `<meta property="og:image" content="${escAttr(ORIGIN + img.src)}" />`,
    `<meta property="og:image:width" content="${img.width}" />`,
    `<meta property="og:image:height" content="${img.height}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
  ];
  if (meta.noindex) tags.push(`<meta name="robots" content="noindex, follow" />`);
  if (meta.jsonLd) tags.push(`<script type="application/ld+json">${meta.jsonLd}</script>`);
  return '<!--prerender:start-->\n    ' + tags.join('\n    ') + '\n    <!--prerender:end-->';
}

// AdSense のスクリプトは、読み物・用語解説・悩み別ガイド・動画一覧・トップなど本文のあるページだけに出す。
// お問い合わせ・検索・404・法務・運営情報のページ（meta.noAds）からは取り除く。
const ADSENSE_BLOCK =
  /\s*<!-- Google AdSense[^>]*-->\s*<script\b[^>]*pagead2\.googlesyndication\.com[^>]*><\/script>/;
if (!ADSENSE_BLOCK.test(template)) {
  throw new Error('index.html に AdSense のスクリプトが見つかりません（prerender.mjs の ADSENSE_BLOCK を確認）');
}

function buildHtml(meta) {
  const body = render(meta.path);
  let html = meta.noAds ? template.replace(ADSENSE_BLOCK, '') : template;
  // <title> 差し替え
  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${escText(meta.title)}</title>`);
  // description 差し替え
  html = html.replace(
    /<meta name="description" content="[\s\S]*?" \/>/,
    `<meta name="description" content="${escAttr(meta.description)}" />`,
  );
  // 追加 head タグを </head> 直前に挿入
  html = html.replace('</head>', `    ${headTags(meta)}\n  </head>`);
  // 本文を #root に流し込む
  html = html.replace('<div id="root"></div>', `<div id="root">${body}</div>`);
  return html;
}

const routes = getRoutes();
let count = 0;
for (const meta of routes) {
  const html = buildHtml(meta);
  const outDir = meta.path === '/' ? DIST : join(DIST, meta.path);
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'index.html'), html, 'utf8');
  count++;
}

// 専用404ページ（GitHub Pages は未知パスで 404.html を返す）。
writeFileSync(
  join(DIST, '404.html'),
  buildHtml({
    path: '/404',
    title: 'ページが見つかりません｜子育てエビデンス相談室',
    description: 'お探しのページは見つかりませんでした。記事一覧・用語解説・サイト内検索からお探しください。',
    noindex: true,
    noAds: true,
  }),
  'utf8',
);

// sitemap.xml を公開対象ルートで再生成（未公開記事・noindex ページは含めない）
const indexableRoutes = routes.filter((m) => !m.noindex);
const sitemap =
  '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  indexableRoutes
    .map((m) => `  <url>\n    <loc>${canonicalUrl(m.path)}</loc>\n  </url>`)
    .join('\n') +
  '\n</urlset>\n';
writeFileSync(join(DIST, 'sitemap.xml'), sitemap, 'utf8');

console.log(`プリレンダリング完了: ${count}ページ + sitemap.xml（${indexableRoutes.length}URL）`);
