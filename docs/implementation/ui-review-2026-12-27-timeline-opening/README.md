# ガントと WBS の開始位置

Chromium で利用者のタイムゾーンを東京にし、UTC の 2026 年 12 月 24 日 16 時 30 分に開きました。日本語のガント（1440 × 749）と WBS（1024 × 749）の両方で、固定列の右に 12 月 25 日の線が見えます。画面外の組立へ左矢印の Enter キーで移動すると、選択や編集を始めずにバーへフォーカスが移ります。右矢印から引渡しのマイルストーンへ移り、「本日へ」で戻る操作も確認しました。

案件期間後の 2027 年 4 月 10 日には、両画面で先頭の未完了工程「設計」を表示しました。工程が 186 件の案件では先頭の 62 件を完了済みにし、60 件ずつの読み込みをまたいで 63 件目の「調達・製作」まで縦横に移動しました。

英語のダークテーマ（1280 × 800）で開始日を選ぶと、案件の開始日である 10 月 5 日が左端になります。前回位置を選び、2027 年 1 月 6 日を左端にした状態でガントを再読み込みしても、同じ位置が表示されました。WBS の前回位置は別に保持し、期間を指定した URL からは指定の開始日を優先します。位置の保存先はこのタブの sessionStorage です。利用できないときは今日、期間外なら最初の未完了工程から表示します。

![today-gantt](images/today-gantt.png)

![today-wbs](images/today-wbs.png)

![jump-wbs](images/jump-wbs.png)

![late-page-gantt](images/late-page-gantt.png)

![start-gantt-en](images/start-gantt-en.png)

![last-settings-en](images/last-settings-en.png)

![today-wbs-en](images/today-wbs-en.png)
