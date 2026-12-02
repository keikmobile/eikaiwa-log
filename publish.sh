#!/bin/sh
# Summarize the newest auto-export (lesson-history-*.json) from ~/Downloads or ~/Downloads/dmm-lesson-tracker, then commit and push.
# If LESSON_HISTORY is set, read that file instead (for a scheduled run on another machine).
# 最新の自動エクスポート（lesson-history-*.json）を ~/Downloads か ~/Downloads/dmm-lesson-tracker から読んで集計し、commit・push する。
# LESSON_HISTORY があれば、そのファイルを読む（別の機械で定期的に動かすとき）。
# -n / --no-git: only write the JSON files, no git at all. / JSON を書くだけで git は一切触らない。
set -eu
cd "$(dirname "$0")"

nogit=
case "${1:-}" in
  -n|--no-git) nogit=1 ;;
  "") ;;
  *) echo "Usage: $0 [-n|--no-git]" >&2; exit 2 ;;
esac

# Data updates go straight to main. On another branch they would be left out of the page.
# データ更新は main に直接入れる。別ブランチだと公開ページに反映されない。
if [ -z "$nogit" ] && [ "$(git branch --show-current)" != main ]; then
  echo "Not on main. Run: git switch main / main ブランチではありません: git switch main" >&2
  exit 1
fi

if [ -n "${LESSON_HISTORY:-}" ]; then
  if [ ! -f "$LESSON_HISTORY" ]; then
    echo "LESSON_HISTORY file not found / LESSON_HISTORY のファイルがありません: $LESSON_HISTORY" >&2
    exit 1
  fi
  src=$LESSON_HISTORY
else
  src=$(ls -t "$HOME"/Downloads/lesson-history-*.json "$HOME"/Downloads/dmm-lesson-tracker/lesson-history-*.json 2>/dev/null | head -1 || true)
fi
if [ -z "$src" ]; then
  echo "No lesson-history-*.json in ~/Downloads or ~/Downloads/dmm-lesson-tracker / ファイルが見つかりません" >&2
  exit 1
fi

# The raw file has teacher names, so it never enters the repo.
# summarize() writes only date, title and minutes. countryCounts() writes only country names, no teacher names.
# 生ファイルは講師名を含むのでリポジトリに入れない。summarize() は日付・教材名・分数だけ、countryCounts() は国名だけ（講師名なし）を書き出す。
# After writing, it checks that no teacher name is in data/ (leak check; lesson titles are not checked). If one is, it puts data/ back and stops.
# 書き出したあと、data/ に講師名がないか確かめる（漏れのチェック。教材の題名は見ない）。あれば data/ を元に戻して止まる。
mkdir -p data
leak=0
node --input-type=module -e '
import { readFileSync, writeFileSync } from "fs";
import { lessonsFromHistory, summarize, dmmToday, dwmReview, topArticles, countryCounts, todayJst, dedupeRecords, teacherNameLeaks } from "./stats.js";
const payload = JSON.parse(readFileSync(process.argv[1], "utf8"));
if (Array.isArray(payload.records)) {
  const n = payload.records.length;
  payload.records = dedupeRecords(payload.records);
  const d = n - payload.records.length;
  if (d) console.error(`Dropped ${d} duplicate lessons / 重複レッスンを ${d} 件除外`);
}
const asOf = dmmToday(new Date(payload.exported_at));
writeFileSync("data/summary.json", JSON.stringify(summarize(lessonsFromHistory(payload), asOf), null, 1) + "\n");
const today = todayJst();
writeFileSync("data/dwm.json", JSON.stringify({ today, items: dwmReview(payload.records, today) }, null, 1) + "\n");
const top = s => topArticles(payload.records, s);
writeFileSync("data/ranking.json", JSON.stringify({ dmm: top("dmm"), nativecamp: top("nativecamp") }, null, 1) + "\n");
const year = asOf.slice(0, 4);
const all = countryCounts(payload.records, null, Infinity).top.map(c => c.name);
const ja = all.filter(n => /[^\x00-\x7F]/.test(n));
if (ja.length) console.error("Countries without an English name (add to stats.js) / 英語名のない国（stats.js に追加）: " + ja.join(", "));
writeFileSync("data/countries.json", JSON.stringify({ year, all: countryCounts(payload.records), this_year: countryCounts(payload.records, year) }, null, 1) + "\n");
const out = ["summary", "dwm", "ranking", "countries"].map(f => JSON.parse(readFileSync(`data/${f}.json`, "utf8")));
const leaks = teacherNameLeaks(payload.records, out);
if (leaks) {
  console.error(`STOP: ${leaks} teacher name(s) found in data/. Nothing is published. / data/ に講師名が ${leaks} 件あります。公開しません。`);
  process.exit(3);
}
' "$src" || leak=$?
if [ "$leak" -ne 0 ]; then
  [ -z "$nogit" ] && git checkout -- data/
  exit "$leak"
fi
if [ -n "$nogit" ]; then
  echo "Wrote data/summary.json, data/dwm.json, data/ranking.json and data/countries.json (no git) / JSON を書き出しました（git なし）: $src"
  exit 0
fi
git add data/summary.json data/dwm.json data/ranking.json data/countries.json
if git diff --cached --quiet; then
  echo "No changes / 変更なし"
  exit 0
fi
git commit -m "log: update $(date +%Y-%m-%d)"
# PRs merged on GitHub make origin/main move ahead; without this, push is rejected.
# GitHub で PR をマージすると origin/main が先に進むので、先に取り込まないと push が拒否される。
git pull --rebase --quiet
git push
echo "Published / 公開しました: $src"
