# 優先順位表｜全60件

2026-12-25 · [工程計画書と着手順](README.md) · [Excel用CSV](priorities.csv)

優先順位は業務への影響を重視した順番です。着手順には先行作業を織り込んでいます。先行・後続の欄にはGitHubに登録した直接の依存関係だけを記載しています。

## P0　業務停止・情報欠落・重大な計算不具合（9件）

|順位|Issue|内容|着手順|先行（Blocked by）|後続（Blocking）|
|---:|---|---|---:|---|---|
|1|[#228](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/228)|申請のあとに案件が少しでも変わると、承認も差し戻しもできなくなる|1|—|[#212](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/212)|
|2|[#207](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/207)|承認方針の「承認者」「代理」が文字の手入力で、入れても使われない|2|—|[#212](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/212)・[#188](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/188)|
|3|[#230](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/230)|Excel 取込で、進捗・状態・親工程・先行工程などが黙って捨てられる|7|—|—|
|4|[#232](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/232)|同時に編集して競合すると、「入力値を保持しています」と出るのに入力が消える|9|[#227](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/227)|—|
|5|[#234](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/234)|先行工程を 2 つ同時に足すと、1 つしか残らない|5|—|—|
|6|[#231](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/231)|「休日をスキップ」で動かすと、作業日数が減る|10|—|—|
|7|[#229](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/229)|工程を動かしても資源割当の期間が元のままで、負荷から消える|12|—|[#194](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/194)|
|8|[#241](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/241)|完了なのに進捗 0%、未着手なのに 100% で保存できる|4|—|—|
|9|[#227](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/227)|日程変更の「変更前後」の表がつぶれ、中身を見ずに申請することになる|8|—|[#232](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/232)|

## P1　業務の信頼性とデータ整合性（18件）

|順位|Issue|内容|着手順|先行（Blocked by）|後続（Blocking）|
|---:|---|---|---:|---|---|
|10|[#233](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/233)|親工程の後に続く工程が、子工程の遅れについてこない|11|—|[#194](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/194)|
|11|[#235](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/235)|負荷で、親工程と子工程の工数を二重に数える|13|—|[#194](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/194)|
|12|[#183](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/183)|日程固定の工程で「完了登録へ進む」を使うと、実績日を入力できないまま完了になる|14|—|[#193](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/193)|
|13|[#215](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/215)|サインアウトのボタンがない|16|[#201](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/201)|—|
|14|[#240](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/240)|完了した工程が概要の「要確認」に残り、遅れている工程が出ない|17|—|—|
|15|[#242](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/242)|複製で、期限が元の日付のまま。資源割当を外しても割当が残る|18|—|—|
|16|[#238](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/238)|同じ工程番号を登録できる|3|—|—|
|17|[#236](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/236)|工数が未入力の工程が 1 件あるだけで、その日の負荷が全部「?」になる|19|—|[#194](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/194)|
|18|[#197](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/197)|案件一覧の進捗が手入力の値のままで、概要の進捗と食い違う|20|—|—|
|19|[#200](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/200)|工程一覧に全体の件数が出ず、「すべて選択」が読み込み済みの 60 件だけになる|21|—|—|
|20|[#201](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/201)|個人設定を保存せずにほかの画面へ移ると、確認なしで変更が消える|15|—|[#215](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/215)|
|21|[#237](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/237)|複製・取込で変えた名前が、「自分の作業」では古いまま|6|—|—|
|22|[#198](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/198)|削除した工程を復元する入口がない|22|—|—|
|23|[#223](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/223)|設定・権限の変更履歴を見る|23|—|—|
|24|[#182](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/182)|工程生成の承認表に、内部の値がそのまま出る|24|—|—|
|25|[#214](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/214)|工程一覧から「取込・出力」へ移ると、絞り込みが引き継がれない|26|—|—|
|26|[#221](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/221)|計画のおかしな点をまとめて検査する|27|—|—|
|27|[#202](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/202)|負荷の内訳で、案件名が 1 文字ずつ縦に並ぶ|28|—|—|

## P2　日常操作の改善と機能拡張（23件）

|順位|Issue|内容|着手順|先行（Blocked by）|後続（Blocking）|
|---:|---|---|---:|---|---|
|28|[#239](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/239)|編集のたびに版が 1 つ増え、版管理が埋まる|29|—|—|
|29|[#208](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/208)|絞り込みと表示モードが、ほかの画面へ行って戻ると消える|25|—|—|
|30|[#205](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/205)|工程を選んだあとの操作が「表示」の中に隠れている|30|—|—|
|31|[#203](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/203)|ガントを開いた直後に、今日も進行中の工程も見えない|31|—|—|
|32|[#213](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/213)|休日を 1 日ずつ手で入れる必要があり、カレンダーの形で見られない|32|—|—|
|33|[#218](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/218)|案件一覧で、遅れの件数と次のマイルストーンを見る|33|—|—|
|34|[#206](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/206)|警告センターで対応状態が見えず、1 件ずつしか変えられず、対応の内容も残せない|34|—|—|
|35|[#209](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/209)|「行内編集」の欄が表の一番下に出て、1 項目ずつしか直せない|35|—|—|
|36|[#212](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/212)|承認を 1 件ずつしかできず、申請を言葉で探せない|36|[#228](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/228)・[#207](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/207)|—|
|37|[#199](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/199)|案件と WBS のタスクを削除できない|37|—|—|
|38|[#210](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/210)|工程一覧から、子工程の追加と並び順の変更ができない|38|—|—|
|39|[#211](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/211)|ガントだけの表示で、工程の親子が分からず、行ごとに折りたためない|39|—|—|
|40|[#204](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/204)|一覧の見出しで並べ替えられない画面が多く、横断画面・マイビューの並びもばらばら|40|—|—|
|41|[#217](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/217)|同じ意味の言葉が、画面によって違う|41|—|—|
|42|[#220](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/220)|実績工数の入力と、計画との比較|42|—|[#193](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/193)|
|43|[#188](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/188)|画面の中の通知（ヘッダーのベルと、自分あての新着の一覧）|43|[#207](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/207)|[#189](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/189)|
|44|[#226](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/226)|全案件をまたぐ検索|44|—|—|
|45|[#224](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/224)|Excel の表を貼り付けて、工程をまとめて追加する|45|—|—|
|46|[#185](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/185)|工程の編集の「資源割当」の欄が狭く、所属つきの名前が折り返し、チェックボックスが縮む|46|—|—|
|47|[#184](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/184)|負荷のグラフの縦軸が全資源で共通のため、資源が多いと 1 人分の棒が低くて読めない|47|—|—|
|48|[#186](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/186)|マイビューの細かい点（開いた直後のエラー、2 列で表の右の列が見えない、アイコンがない）|48|—|—|
|49|[#190](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/190)|遅れた理由の記録と集計|49|—|—|
|50|[#219](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/219)|工程・案件の状態を設定で増やす|50|—|—|

## P3　応用機能と表示改善（10件）

|順位|Issue|内容|着手順|先行（Blocked by）|後続（Blocking）|
|---:|---|---|---:|---|---|
|51|[#194](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/194)|負荷が超えたときの移し先の候補|51|[#229](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/229)・[#233](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/233)・[#235](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/235)・[#236](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/236)|—|
|52|[#195](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/195)|完了した案件を雛形にする|52|—|—|
|53|[#193](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/193)|タブレットでの現場入力|53|[#220](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/220)・[#183](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/183)|—|
|54|[#191](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/191)|計画と実績の進み具合の推移グラフ|54|—|—|
|55|[#192](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/192)|ガント・工程一覧の印刷（PDF）|55|—|—|
|56|[#189](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/189)|工程ごとのコメント（やりとりと、相手を指定した通知）|56|[#188](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/188)|—|
|57|[#225](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/225)|画面のヘルプと用語の説明|57|—|—|
|58|[#222](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/222)|ガントのバーの色を条件で決める|58|—|—|
|59|[#216](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/216)|細かい表示の修正（左右分割の工程名が「基本…」までしか見えない・ブラウザーのタブ名が全画面で同じ）|59|—|—|
|60|[#187](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/187)|1024px の横断画面で、「期間開始」と「期間終了」の欄の幅がそろわない|60|—|—|
