# eikaiwa-log

My public English lesson log. It shows total hours, lesson count, the day streak (with its start date), milestone cards (the date each 500 hours was reached, the days between them, and a "next" card with hours left and a rough date from the last 30 days' pace; every 100 hours in a folded list), hours this week / month / year (compared with the same span of the previous period), a heatmap by year with hours per year, lessons per month (DMM / NC), a calendar with minutes per day and, per month, the total and the daily average (for the heatmap and the calendar, only this year is open; older years back to the first lesson are folded), Daily News to review (Day-Week-Month), the top 15 Daily News articles for DMM and NC, and the last 20 lessons.

英会話レッスンの公開ログ。合計時間・レッスン数・連続日数（開始日つき）・節目カード（500時間ごとの達成日と前の節目からの日数、残り時間と直近30日のペースでの予想日を出す「次」カード。100時間ごとは折りたたみ）・今週／今月／今年の時間（前の期間の同じ時点と比較）・年ごとのヒートマップと年間時間・月別のレッスン数（DMM／NC、年ごとの合計と1日平均、1年／3年／5年／全期間・いつから〜いつまで（年・月）で期間指定、スライダーで拡大）・日ごとの時間のカレンダー（月ごとに合計と1日平均。ヒートマップとカレンダーは今年だけ表示、最初のレッスンの年までの去年以前は折りたたみ）・復習するデイリーニュース（Day-Week-Month）・DMM／NC 別のよく受けた記事トップ15・直近20件を表示する。

Live page / 公開ページ: https://keikmobile.github.io/eikaiwa-log/

## Data / データ

`publish.sh` reads the newest `lesson-history-*.json` (the dmm-lesson-tracker auto-export) on your Mac, or the file in `LESSON_HISTORY` if it is set.
It writes only 4 files under `data/`. The raw file has teacher names, so it is never committed.
Before committing, it checks that no teacher name from the raw file is in `data/` (lesson titles are skipped, since a name like "May" is also a word there). If one is found, it puts `data/` back, publishes nothing and exits with code 3.

`publish.sh` は Mac 上で最新の `lesson-history-*.json`（dmm-lesson-tracker の自動エクスポート）を読む。`LESSON_HISTORY` があれば、そのファイルを読む。
書き出すのは `data/` の4ファイルだけ。生ファイルは講師名を含むので、コミットしない。
commit の前に、生ファイルの講師名が `data/` に入っていないか確かめる（教材の題名は見ない。"May" のような名前は題名の単語でもあるため）。見つかったら `data/` を元に戻し、何も公開せず終了コード 3 で止まる。

- `data/summary.json`: export day (`as_of`), export time of the input (`exported_at`, used to stop older inputs), total minutes, lesson count, minutes per day, lessons (DMM / NC) and minutes per month (`by_month`), last 20 lessons with date, title and minutes, and the day each 100 hours was first reached (`milestones.hours`: `n` hours and `date`; minutes are added day by day by lesson date, a lesson without minutes adds 0). When a record has `duration_sec` (NativeCamp gives the length as MM:SS), minutes come from the seconds, so the NC total matches the NC site; sums are rounded to whole minutes once (total, per day, per month). Older records without it use `duration_min`.
  エクスポート日（`as_of`）・入力のエクスポート時刻（`exported_at`。古い入力を止めるのに使う）・合計分数・レッスン数・日ごとの分数・月別のレッスン数（DMM／NC）と分数（`by_month`）・直近20件の日付・教材名・分数・100時間ごとに初めて達した日（`milestones.hours`：`n` 時間と `date`。レッスン日ごとに分数を足す。分数のないレッスンは0分）。記録に `duration_sec` があれば（NativeCamp は時間を MM:SS で出す）秒から分を出すので、NC の合計が NC のサイトと合う。合計・日ごと・月ごとに足してから一度だけ分に丸める。`duration_sec` のない古い記録は `duration_min` を使う。
- `data/dwm.json`: Daily News lessons from exactly 1 day, 1 week and 30 days before today (JST), for review. Each item has `label`, `date`, `source` and `title` (the lesson type if there is no title); `items` is empty when nothing matches. It uses the plain JST date (no 25:30 rule). If the file is not from today, the page shows "as of".
  今日（JST）からちょうど1日前・1週間前・30日前のデイリーニュース（復習用）。各項目は `label`・`date`・`source`・`title`（教材名がなければレッスン種別）。該当なしなら `items` は空。日付は JST の日付そのまま（25:30 ルールなし）。今日のファイルでなければページに「as of」を表示する。
- `data/ranking.json`: the 15 Daily News articles you took most often, for DMM (`dmm`) and NC (`nativecamp`) separately. Each item has `title` and `count`. Lessons without a title are skipped; ties go by title order.
  受講回数の多いデイリーニュース記事トップ15を DMM（`dmm`）と NC（`nativecamp`）別に。各項目は `title`・`count`。教材名のないレッスンは除外、同数なら教材名順。

- `data/countries.json`: lessons per teacher country, for all time (`all`) and the export year (`this_year`, year in `year`). Each has `total`, the Top 10 (`top`: `name`, `count`) and the rest (`other`). Only country names, no teacher names. Lessons without a country are skipped. Japanese names (DMM) become English (same as NC); `publish.sh` warns about names it cannot convert.
  講師の国ごとのレッスン数。全期間（`all`）とエクスポート年（`this_year`、年は `year`）。それぞれ `total`・Top10（`top`：`name`・`count`）・残り（`other`）。国名のみで講師名は含まない。国のないレッスンは除外。日本語の国名（DMM）は英語（NC と同じ）に変換。変換できない名前は `publish.sh` が警告する。

The page hides the review, ranking and country sections when their file is missing or empty, and the milestone section until `publish.sh` writes `milestones`. The "next" card is made in the page from `minutes_by_date`.
復習・ランキング・国籍のセクションは、ファイルがないか空なら表示しない。節目のセクションは `publish.sh` が `milestones` を書き出すまで表示しない。「次」カードはページが `minutes_by_date` から計算する。

DMM lessons that start up to 25:30 (01:30) count as the previous day, like DMM does. / DMM と同じく、25:30（翌1:30）開始までのレッスンは前日扱い。
Lessons without a title are counted and shown as "—". A file in an unknown format is rejected.
教材名のないレッスンも数え、「—」と表示する。不明な形式のファイルは拒否する。

## Update / 更新

1. Turn on auto-export in the extension, or export the lesson history from the popup (saved to `~/Downloads` or `~/Downloads/dmm-lesson-tracker`)
   拡張機能の自動エクスポートをオンにする（または popup から履歴をエクスポート）
2. Run / 実行:

```bash
./publish.sh
```

It writes the 4 JSON files, commits them, and pushes to `main` (the live page updates in 1–2 min). If nothing changed, it does not commit. It stops if you are not on `main`.
4つの JSON を書き出し、commit して `main` に push する（1〜2分で公開ページに反映）。変更がなければ commit しない。`main` ブランチでなければ止まる。

It also runs automatically every 3 hours from a scheduler outside this repo, with `LESSON_HISTORY` pointing to the newest synced export. Running it by hand on the Mac still works.
このリポジトリの外のスケジューラから3時間ごとに自動でも動く（`LESSON_HISTORY` で同期済みの最新のエクスポートを指定）。Mac で手で動かしてもよい。

### Safe to run from two machines / 2台から動かしても大丈夫

`publish.sh` first runs `git pull --ff-only`, so it always starts from the newest `main` (what the live page shows). Then:
`publish.sh` は最初に `git pull --ff-only` をして、いつも最新の `main`（公開中のページ）から始める。そのあと:

- If the input export is older than the site (`exported_at` in `data/summary.json`; older pages without it use `as_of`), it writes nothing and exits with code 4. Export again, or use `--force` to publish it anyway.
  入力のエクスポートがサイトより古い（`data/summary.json` の `exported_at`。それが無い古いページは `as_of`）と、何も書かずにコード 4 で止まる。もう一度エクスポートするか、`--force` でそのまま公開する。
- If the clone has uncommitted changes, or `main` has commits that are not on GitHub, it stops with code 5. Check `git status`.
  未コミットの変更があるか、GitHub に無い commit が `main` にあると、コード 5 で止まる。`git status` を見る。
- If someone pushed while it ran and `data/` conflicts, it drops its own commit, pushes nothing and exits with code 5. Just run it again.
  実行中に誰かが push して `data/` が衝突したら、自分の commit を捨て、push せずにコード 5 で止まる。もう一度動かせばよい。

Exit codes / 終了コード: 0 = published or no change / 公開した・変更なし, 3 = teacher name found / 講師名あり, 4 = input older than the site / 入力が古い, 5 = git could not sync / git を合わせられない.

When the scheduled run is down, publish from the Mac / 自動の更新が止まっているときは Mac から:

```bash
git switch main
./publish.sh        # reads the newest lesson-history-*.json in ~/Downloads
```

To use a specific file / ファイルを指定する:

```bash
LESSON_HISTORY=/path/to/lesson-history-latest.json ./publish.sh
```

To only write the JSON files without git (works on any branch) / git を使わず JSON だけ書き出す（どのブランチでも可）:

```bash
./publish.sh -n
```

To publish an input that is older than the site (for example to undo a bad update) / サイトより古い入力を公開する（間違った更新を戻すときなど）:

```bash
./publish.sh --force
```

## Setup / 初期設定

1. Create the public repo `eikaiwa-log` on GitHub, then / GitHub で公開リポジトリを作成し:
   `git remote add origin https://github.com/<user>/eikaiwa-log.git`
   (SSH also works if your SSH key is registered on GitHub / SSH 鍵を登録済みなら SSH でも可)
2. Use your GitHub noreply email in this repo only (Settings → Emails) / このリポジトリだけ noreply アドレスを使う:
   `git config user.email <id>+<user>@users.noreply.github.com`
3. Settings → Pages → Deploy from branch `main` / root
   The page is at `https://<user>.github.io/eikaiwa-log/` (example: https://keikmobile.github.io/eikaiwa-log/)
   公開 URL は `https://<user>.github.io/eikaiwa-log/`（例：https://keikmobile.github.io/eikaiwa-log/）
4. Node.js 22+ is needed for `publish.sh` and tests / `publish.sh` とテストに Node.js 22 以上が必要

## Preview / プレビュー

```bash
python3 -m http.server 8767
```

Open http://localhost:8767/ (opening `index.html` directly fails, because `fetch` does not work from `file://`).
http://localhost:8767/ を開く（`index.html` を直接開くと `fetch` が動かず失敗する）。

## Test / テスト

```bash
node --test
```
