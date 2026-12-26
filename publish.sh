#!/bin/sh
# Summarize the newest auto-export (lesson-history-*.json) from ~/Downloads or ~/Downloads/dmm-lesson-tracker, then commit and push.
# If LESSON_HISTORY is set, read that file instead (for a scheduled run on another machine).
# 最新の自動エクスポート（lesson-history-*.json）を ~/Downloads か ~/Downloads/dmm-lesson-tracker から読んで集計し、commit・push する。
# LESSON_HISTORY があれば、そのファイルを読む（別の機械で定期的に動かすとき）。
# -n / --no-git: only write the JSON files, no git at all. / JSON を書くだけで git は一切触らない。
# -f / --force: publish even if the input is older than the site. / 入力がサイトより古くても公開する。
# Safe to run on any machine: it first pulls main (fast-forward only), and stops if the input export is older than the site.
# どの機械で動かしてもよい: まず main を pull し（fast-forward だけ）、入力のエクスポートがサイトより古ければ止まる。
# Exit codes / 終了コード: 3 = teacher name found / 講師名あり, 4 = input older than the site / 入力が古い,
#   5 = git could not sync with GitHub (local changes or commits) / GitHub と合わせられない
set -eu
cd "$(dirname "$0")"

nogit=
force=
for arg in "$@"; do
  case "$arg" in
    -n|--no-git) nogit=1 ;;
    -f|--force) force=1 ;;
    *) echo "Usage: $0 [-n|--no-git] [-f|--force]" >&2; exit 2 ;;
  esac
done

# Data updates go straight to main. On another branch they would be left out of the page.
# データ更新は main に直接入れる。別ブランチだと公開ページに反映されない。
if [ -z "$nogit" ] && [ "$(git branch --show-current)" != main ]; then
  echo "Not on main. Run: git switch main / main ブランチではありません: git switch main" >&2
  exit 1
fi

# Get the newest site data first, so data/summary.json below is what the site shows now,
# and the commit at the end goes on top of GitHub's main without a conflict.
# 先に最新のサイトのデータを取る。下で比べる data/summary.json が今のサイトと同じになり、最後の commit も衝突しない。
if [ -z "$nogit" ]; then
  if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
    echo "STOP: this clone has uncommitted changes. Commit or undo them first (git status). / 未コミットの変更があります。先に commit か元に戻してください（git status）" >&2
    exit 5
  fi
  if ! git pull --ff-only --quiet; then
    echo "STOP: could not fast-forward main from GitHub (local commits?). Check git status / git log origin/main..main. / GitHub の main に fast-forward できません（手元だけの commit？）。git status と git log origin/main..main を確認" >&2
    exit 5
  fi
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
PUBLISH_FORCE="$force" node --input-type=module -e '
import { readFileSync, writeFileSync, existsSync } from "fs";
import { lessonsFromHistory, summarize, dmmToday, dwmReview, topArticles, countryCounts, todayJst, dedupeRecords, teacherNameLeaks, olderThanPublished } from "./stats.js";
const payload = JSON.parse(readFileSync(process.argv[1], "utf8"));
const asOf = dmmToday(new Date(payload.exported_at));
// Do not let the site go backwards (e.g. an old export on the Mac after the scheduled run published a newer one).
// サイトを巻き戻さない（例: 自動の更新が新しいのを公開したあとに、Mac の古いエクスポートで動かしたとき）。
let published = null;
try { if (existsSync("data/summary.json")) published = JSON.parse(readFileSync("data/summary.json", "utf8")); } catch { published = null; }
const older = olderThanPublished(published, payload.exported_at, asOf);
if (older && !process.env.PUBLISH_FORCE) {
  console.error(`STOP: ${older}. Nothing is written. Export again, or run with --force. / 入力がサイトより古いので何も書きません。もう一度エクスポートするか --force で`);
  process.exit(4);
}
if (older) console.error(`--force: ${older}, publishing anyway / 古いけれど公開します`);
if (Array.isArray(payload.records)) {
  const n = payload.records.length;
  payload.records = dedupeRecords(payload.records);
  const d = n - payload.records.length;
  if (d) console.error(`Dropped ${d} duplicate lessons / 重複レッスンを ${d} 件除外`);
}
// exported_at: when the input was exported, for the check above next time. / 次回の上の確認用に、入力のエクスポート時刻も残す
writeFileSync("data/summary.json", JSON.stringify({ ...summarize(lessonsFromHistory(payload), asOf), exported_at: payload.exported_at ?? null }, null, 1) + "\n");
const today = todayJst();
writeFileSync("data/dwm.json", JSON.stringify({ today, items: dwmReview(payload.records, today) }, null, 1) + "\n");
const top = s => topArticles(payload.records, s);
writeFileSync("data/ranking.json", JSON.stringify({ dmm: top("dmm"), nativecamp: top("nativecamp") }, null, 1) + "\n");
const year = asOf.slice(0, 4);
const all = countryCounts(payload.records, null, Infinity).top.map(c => c.name);
const ja = all.filter(n => /[\u3040-\u30ff\u4e00-\u9fff]/.test(n));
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
# Someone may have pushed while this ran (a merged PR, or the other machine). Code changes rebase fine.
# If data/ conflicts, drop this commit and ask for a re-run (it starts again from the newest main).
# 動いている間に誰かが push したかもしれない（マージした PR、もう一方の機械）。コードの変更なら rebase で入る。
# data/ が衝突したら、この commit を捨ててもう一度動かしてもらう（最新の main からやり直す）。
if ! git pull --rebase --quiet; then
  git rebase --abort 2>/dev/null || true
  git reset --quiet --hard '@{u}'
  echo "STOP: the site changed on GitHub while this ran. Nothing was pushed. Run ./publish.sh again. / 実行中に GitHub 側が変わりました。push していません。もう一度 ./publish.sh を" >&2
  exit 5
fi
git push
echo "Published / 公開しました: $src"
