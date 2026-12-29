// タグと本文の一致で関連コンテンツを選ぶときの共通処理。
// 部分一致のままだと、別の語の一部や打ち消しの文脈に一致してしまう組み合わせがある
// （例: タグ「しつけ」が「寝かしつけ」や「しつけの問題ではない」に一致する）。
// そうした語句を、照合の前に本文から取り除く。
const FALSE_FRIENDS: Record<string, string[]> = {
  しつけ: ['寝かしつけ', 'しつけの問題', 'しつけのせい'],
};

/** key（タグ）が hay（タイトルや要約）に、意味のある形で含まれているか。 */
export function matchesTag(hay: string, key: string): boolean {
  const drop = FALSE_FRIENDS[key];
  const text = drop ? drop.reduce((s, w) => s.split(w).join(''), hay) : hay;
  return text.includes(key);
}

/** keys のうち hay に一致するタグの数。 */
export function tagScore(hay: string, keys: string[]): number {
  return keys.filter((k) => matchesTag(hay, k)).length;
}
