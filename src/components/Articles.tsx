import { articles, isPublished, type Article } from '../articles';
import { AuthorCard } from './AuthorCard';

// 本文中の URL をクリック可能なリンクに変換する（parentNote 用）。
function linkify(text: string) {
  return text.split(/(https?:\/\/[^\s]+)/g).map((part, i) =>
    /^https?:\/\//.test(part) ? (
      <a key={i} href={part} target="_blank" rel="noopener noreferrer">
        {part}
      </a>
    ) : (
      part
    ),
  );
}

// 現在の記事と関連度が高い記事を最大3件抽出する。
// タイトル・リードに共通する単語（2文字以上）の数で簡易スコアリング。
// 参考文献のリンク先が、原典ではなく運営者による日本語の解説記事かどうか。
function isCommentary(url: string): boolean {
  return /^https?:\/\/risan\.jpn\.org\//.test(url);
}

function relatedArticles(current: Article, limit = 3): Article[] {
  const published = articles.filter((a) => isPublished(a) && a.slug !== current.slug);
  const src = (current.title + ' ' + current.lead).split(/[\s、。,.\-・/／\n]+/).filter((t) => t.length >= 2);
  return published
    .map((a) => {
      const hay = a.title + ' ' + a.lead;
      const score = src.filter((w) => hay.includes(w)).length;
      return { a, score };
    })
    .filter(({ score }) => score > 0)
    .sort((x, y) => y.score - x.score)
    .slice(0, limit)
    .map(({ a }) => a);
}

export function ArticlesList() {
  // 公開日が到来した記事のみを、公開日の新しい順に表示する。
  const visible = articles
    .filter((a) => isPublished(a))
    .slice()
    .sort((a, b) => b.posted.localeCompare(a.posted));
  return (
    <div className="legal">
      <h1>読み物（エビデンス記事）</h1>
      <p className="sub">
        子育ての悩みに、学術研究の知見をもとにした一般的な情報をお届けします。
      </p>
      <ul className="alist">
        {visible.map((a) => (
          <li key={a.slug} className="arow">
            <a className="alink" href={`/articles/${a.slug}`}>
              <span className="atitle">{a.title}</span>
              <span className="alead">{a.lead}</span>
              <span className="ameta">約{a.readMin}分 ・ 投稿日 {a.posted} ・ 更新日 {a.updated}</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ArticleView({ article }: { article: Article }) {
  const related = relatedArticles(article);
  return (
    <article className="legal article">
      <h1>{article.title}</h1>
      <p className="amtop muted">投稿日 {article.posted} ・ 更新日 {article.updated} ・ 約{article.readMin}分で読めます</p>
      <p className="alead-top">{article.lead}</p>
      {article.heroImage && (
        <figure className="article-hero">
          {/* ヒーロー画像は 1200×675 で統一（scripts/optimize-images.mjs）。CLS対策で寸法を明示 */}
          <img
            src={article.heroImage.src}
            alt={article.heroImage.alt}
            width={1200}
            height={675}
            decoding="async"
            {...({ fetchpriority: 'high' } as Record<string, string>)}
          />
        </figure>
      )}

      {article.sections.map((s, i) => (
        <section key={i}>
          <h3>{s.heading}</h3>
          {s.body.map((p, j) => (
            <p key={j}>{p}</p>
          ))}
        </section>
      ))}

      <h3>今日からできること</h3>
      <ul className="steps">
        {article.steps.map((s, i) => (
          <li key={i}>{s}</li>
        ))}
      </ul>

      {article.parentNote && article.parentNote.length > 0 && (
        <aside className="parent-note">
          <h3 className="parent-note-h">この内容について親として感じたこと</h3>
          {article.parentNote.map((p, i) => (
            <p key={i}>{linkify(p)}</p>
          ))}
        </aside>
      )}

      <h3>参考にした研究</h3>
      <p className="refs-note muted">
        {article.references.some((r) => isCommentary(r.url))
          ? '論文や公的機関のページに直接リンクしています。日本語の解説記事にリンクしている研究には、原典（英語論文）を探せる Google Scholar 検索へのリンクを添えています。'
          : '各研究の原典（論文や公的機関のページ）に直接リンクしています。'}
      </p>
      <ul className="refs">
        {article.references.map((r, i) => {
          // 原典に直接リンクしている文献には、検索リンクを付けない。
          // 解説記事へのリンクのときだけ、ラベルの書誌部分（「（」より前）で原典を検索できるようにする。
          const query = r.label.split('（')[0].trim();
          const scholarUrl = `https://scholar.google.com/scholar?q=${encodeURIComponent(query)}`;
          return (
            <li key={i}>
              <a href={r.url} target="_blank" rel="noopener noreferrer">
                {r.label}
              </a>
              {isCommentary(r.url) && (
                <>
                  <span className="ref-sep"> ／ </span>
                  <a className="ref-scholar" href={scholarUrl} target="_blank" rel="noopener noreferrer">
                    原典を探す（Google Scholar）
                  </a>
                </>
              )}
            </li>
          );
        })}
      </ul>

      {article.relatedTerms && article.relatedTerms.length > 0 && (
        <>
          <h3>関連する用語解説</h3>
          <ul className="refs">
            {article.relatedTerms.map((t) => (
              <li key={t.slug}>
                <a href={`/glossary/${t.slug}`}>{t.term}</a>
              </li>
            ))}
          </ul>
        </>
      )}

      {related.length > 0 && (
        <>
          <h3>関連する記事</h3>
          <ul className="alist">
            {related.map((a) => (
              <li key={a.slug} className="arow">
                <a className="alink" href={`/articles/${a.slug}`}>
                  <span className="atitle">{a.title}</span>
                  <span className="alead">{a.lead}</span>
                </a>
              </li>
            ))}
          </ul>
        </>
      )}

      <AuthorCard />

      <div className="article-note">
        <p className="muted">
          本記事は子育て世代向けの一般的な情報提供を目的としたものであり、診断・治療・個別の専門的助言を
          提供するものではありません。お子さんの発達・健康・心理に関する個別の判断が必要な場合は、
          小児科医・心療内科医・臨床心理士・学校・自治体の相談窓口など、専門機関にご相談ください。
        </p>
        <p className="muted">運営: 合同会社5マイクロ</p>
      </div>

      <p className="article-back">
        <a className="link" href="/articles">← 記事一覧へ</a>
      </p>
    </article>
  );
}
