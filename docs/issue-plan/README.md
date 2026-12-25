# 工程管理ワークスペース｜未解決Issueの優先順位と実施計画

[優先順位表を開く](priorities.md) · [CSVを開く](priorities.csv)

2026-12-25 UTC ｜ [dse-leading-edge-technology-study/dreamy-process-management-tool](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues?q=is%3Aissue+is%3Aopen) ｜ main `219e822` ｜ 未解決60件・未解決PR 0件

**最初に #228 と #207 で、誰がどの申請を処理できるかを正す。** 同時に #230 の未対応列がある取込は、行・列を示して確定を保留できるようにする。全列の反映は保存規則をそろえた後の着手順7で仕上げる。#229 の修正までは日程変更後に割当期間を照合する。

## GitHubに登録済みの依存関係（2026-12-25）

先行11件、後続7件、直接の依存関係12件。#188 は両方に該当する。下の全件表の「先行」は作業効率を考慮した推奨順も含む。

|後続Issue|Blocked by（先行Issue）|先に必要なこと|
|---|---|---|
|#212 一括承認|#228・#207|同一案件での連続承認と承認者の判定|
|#188 通知|#207|承認依頼の宛先判定|
|#189 コメント|#188|相手を指定した新着通知|
|#193 タブレット入力|#220・#183|実績工数の保存と日程固定時の完了処理|
|#215 サインアウト|#201|未保存の変更の確認|
|#232 競合解消|#227|競合時の比較表の全項目表示|
|#194 負荷の移し先候補|#229・#233・#235・#236|移動後の割当、後続制約、親子と工数未入力を含む負荷計算|

## 順位の読み方

- 優先順位は、業務停止・権限逸脱・気づきにくい情報欠落、誤った計画判断、日常作業の頻度、代替手段の順に重視した。発生頻度の実測値やリリース期日の指定はないため、同区分内は波及先の広さも考慮した推奨順。
- **着手順**は1人で進める場合の順番。優先度の高いIssueから、先に必要な作業を繰り上げている。先行欄は設計やテストの再利用を含む推奨関係で、GitHub上のブロック指定ではない。
- **並行段階**は推奨先行作業を満たす最短段数。複数人なら先行が終わったものから優先順位順に着手できる。段階内の全件完了を待つ必要はない。日数の見積もりには使わない。

|区分|件数|判断と完了の目安|
|---|---:|---|
|P0|9|次の業務検証に先立ち、承認の停止・入力消失・重要な計算誤りを解消する|
|P1|18|試行範囲を広げる前に、負荷・実績・一覧・復元・監査の信頼性を確保する|
|P2|23|日常操作を短縮し、既存の承認・入力・集計を拡張する|
|P3|10|安定した計算を使う提案機能、利用端末・帳票の拡張、局所的な表示改善を進める|

## 並行で始める場合

|担当領域|最初の流れ|結合時の確認|
|---|---|---|
|承認|#228 と #207 → #223・#212|別工程の連続承認、同一工程の競合と差し戻し、代理期間外の拒否。#212 は #182 も待つ|
|画面・競合|#227 → #232、#201 → #215|1440×749で全差分を読み、競合後に双方の編集が残る。利用者を切り替えて前の条件が見えない|
|取込・実績|#238・#241・#237 と日程側の #234 → #230 → #221|Excelの往復で親子・先行・進捗・状態・名称を照合。無視される列は事前に特定|
|日程・負荷|#234・#231 → #233 → #229 → #242。別途 #235 → #236|休日を越えても5稼働日を保持。移動先で割当を数え、親子の重複と未入力を分ける|

複数領域が `src/Web/src/shared/api/stub.ts` を変更する。#234 の担当を一本化し、承認・取込・複製のテストで同じ工程データを使う。#239 で履歴を整理しても #228 の競合検知を外さない。

## 全件の着手順

|着手順|優先順位|区分|Issue・件名|先行|並行段階|判断理由・実施方針|
|---:|---:|---|---|---|---:|---|
|1|1|P0|[#228](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/228) 申請のあとに案件が少しでも変わると、承認も差し戻しもできなくなる|—|1|別工程の更新で承認も差し戻しも止まる。対象工程の競合だけを止め、差し戻し経路を確保する|
|2|2|P0|[#207](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/207) 承認方針の「承認者」「代理」が文字の手入力で、入れても使われない|—|1|承認者設定が効かず責任分界が崩れる。指定者・代理期間・対象外の拒否を検証する|
|3|16|P1|[#238](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/238) 同じ工程番号を登録できる|—|1|同一番号で取込先を取り違えうる。案件内の重複を検出し既存の相手を示す|
|4|8|P0|[#241](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/241) 完了なのに進捗 0%、未着手なのに 100% で保存できる|—|1|完了数と進捗の矛盾が全集計に波及する。保存時に状態・進捗・実績日の整合を取る|
|5|5|P0|[#234](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/234) 先行工程を 2 つ同時に足すと、1 つしか残らない|—|1|複数の先行条件が欠落し後続日程を誤る。2件追加から承認後まで追う|
|6|21|P1|[#237](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/237) 複製・取込で変えた名前が、「自分の作業」では古いまま|—|1|旧名称で作業を取り違える。複製と取込の名称参照元を統一する|
|7|3|P0|[#230](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/230) Excel 取込で、進捗・状態・親工程・先行工程などが黙って捨てられる|#238・#241・#234・#237|2|Excelの変更が黙って消える。先に未対応列を警告し、番号・状態・依存関係を往復検証する|
|8|9|P0|[#227](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/227) 日程変更の「変更前後」の表がつぶれ、中身を見ずに申請することになる|—|1|申請差分と競合比較を読めない。共通ダイアログで全行を確認可能にする|
|9|4|P0|[#232](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/232) 同時に編集して競合すると、「入力値を保持しています」と出るのに入力が消える|#227|2|競合解消で入力が消える。各自の変更を項目別に残し、同じ項目の競合は選択させる|
|10|6|P0|[#231](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/231) 「休日をスキップ」で動かすと、作業日数が減る|—|1|休日越しで作業日数が縮む。直接移動と連鎖移動に同じ稼働日計算を使う|
|11|10|P1|[#233](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/233) 親工程の後に続く工程が、子工程の遅れについてこない|#231・#234|2|子の遅延が親の後続に伝わらない。親の終了日を再計算して後続へ反映する|
|12|7|P0|[#229](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/229) 工程を動かしても資源割当の期間が元のままで、負荷から消える|#231・#233|3|移動した工数が負荷から消える。移動・複製後の割当期間を共通の規則で補正する|
|13|11|P1|[#235](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/235) 負荷で、親工程と子工程の工数を二重に数える|—|1|親子の二重計上で過負荷を誤認する。概要と同じ集計単位で40hの例を検証する|
|14|12|P1|[#183](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/183) 日程固定の工程で「完了登録へ進む」を使うと、実績日を入力できないまま完了になる|#241|2|固定日程から実績日なしで完了できる。計画日は固定したまま実績入力を検証する|
|15|20|P1|[#201](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/201) 個人設定を保存せずにほかの画面へ移ると、確認なしで変更が消える|—|1|画面移動で未保存の入力を失う。変更時だけ離脱確認を出す|
|16|13|P1|[#215](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/215) サインアウトのボタンがない|#201|2|共用端末で前の利用者の操作として残る。離脱確認と利用者別の状態消去を組み合わせる|
|17|14|P1|[#240](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/240) 完了した工程が概要の「要確認」に残り、遅れている工程が出ない|#241|2|完了済みが残り実際の遅れを見逃す。警告と概要で同じ未完了判定を使う|
|18|15|P1|[#242](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/242) 複製で、期限が元の日付のまま。資源割当を外しても割当が残る|#229・#237|4|複製直後に期限超過や意図しない負荷が出る。期限移動と詳細割当の除外を同時に確認する|
|19|17|P1|[#236](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/236) 工数が未入力の工程が 1 件あるだけで、その日の負荷が全部「?」になる|#235|2|未入力1件で既知の負荷も読めない。既知分の率と未入力の有無を別表示する|
|20|18|P1|[#197](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/197) 案件一覧の進捗が手入力の値のままで、概要の進捗と食い違う|#241|2|案件選定に使う進捗が画面間で違う。一覧・概要・Excelで集計方法を共有する|
|21|19|P1|[#200](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/200) 工程一覧に全体の件数が出ず、「すべて選択」が読み込み済みの 60 件だけになる|—|1|全選択でも126件漏れる。読込済み60件と条件一致186件を明示して選び分ける|
|22|22|P1|[#198](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/198) 削除した工程を復元する入口がない|—|1|誤削除から自力で戻れない。削除済み工程の検索と復元を先に用意する|
|23|23|P1|[#223](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/223) 設定・権限の変更履歴を見る|#207|2|権限の変更経緯を追えない。承認者設定を含む変更前後と操作者を記録する|
|24|24|P1|[#182](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/182) 工程生成の承認表に、内部の値がそのまま出る|#227|2|内部値だけでは承認判断を誤る。生成・資源・マスタの差分を名称に変換する|
|25|29|P2|[#208](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/208) 絞り込みと表示モードが、ほかの画面へ行って戻ると消える|#215|3|条件消失が再操作と誤出力を招く。利用者別に条件を復元し解除も可能にする|
|26|25|P1|[#214](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/214) 工程一覧から「取込・出力」へ移ると、絞り込みが引き継がれない|#208・#200|4|画面外の行まで出力しうる。条件・列・全件範囲を出力へ渡す|
|27|26|P1|[#221](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/221) 計画のおかしな点をまとめて検査する|#230・#233・#241|3|保存前検査だけでは既存の不整合が残る。取込後と版確定前に一括検査する|
|28|27|P1|[#202](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/202) 負荷の内訳で、案件名が 1 文字ずつ縦に並ぶ|#235・#236|3|負荷の根拠を追えない。横書きに直し内訳合計と計画工数を突合する|
|29|28|P2|[#239](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/239) 編集のたびに版が 1 つ増え、版管理が埋まる|#228|2|編集履歴が確定版を埋める。競合検知用の版を維持し表示と履歴を分ける|
|30|30|P2|[#205](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/205) 工程を選んだあとの操作が「表示」の中に隠れている|#200・#227|2|対象を選んでも操作が見つからない。選択件数と変更ボタンを並べる|
|31|31|P2|[#203](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/203) ガントを開いた直後に、今日も進行中の工程も見えない|—|1|初期表示で作業位置が分からない。今日か最初の未完了へ移動する|
|32|32|P2|[#213](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/213) 休日を 1 日ずつ手で入れる必要があり、カレンダーの形で見られない|#231・#236|3|休日の登録漏れが日程と稼働可能時間に響く。連休・祝日・休暇を検証する|
|33|33|P2|[#218](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/218) 案件一覧で、遅れの件数と次のマイルストーンを見る|#240・#208|4|案件単位で遅れを絞れない。次の節目を示し遷移先の件数と照合する|
|34|34|P2|[#206](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/206) 警告センターで対応状態が見えず、1 件ずつしか変えられず、対応の内容も残せない|#240|3|警告対応の重複を減らす。一括確認と担当・メモの保存を組み合わせる|
|35|35|P2|[#209](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/209) 「行内編集」の欄が表の一番下に出て、1 項目ずつしか直せない|#232・#241|3|連続入力の負担が大きい。共通の競合処理と整合チェックを行内編集にも適用する|
|36|36|P2|[#212](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/212) 承認を 1 件ずつしかできず、申請を言葉で探せない|#207・#228・#182|3|一括承認で誤判断が広がりうる。個別の権限判定と失敗理由を再利用する|
|37|37|P2|[#199](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/199) 案件と WBS のタスクを削除できない|#198|2|案件・WBSの整理を可能にする。削除前の影響件数と復元・権限をセットで確認する|
|38|38|P2|[#210](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/210) 工程一覧から、子工程の追加と並び順の変更ができない|#233・#238|3|階層編集の手間を減らす。親指定・順序保存・深さ制限を検証する|
|39|39|P2|[#211](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/211) ガントだけの表示で、工程の親子が分からず、行ごとに折りたためない|#210|4|一覧とガントで階層の見え方が違う。折りたたみ状態を共有する|
|40|40|P2|[#204](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/204) 一覧の見出しで並べ替えられない画面が多く、横断画面・マイビューの並びもばらばら|#208・#210|4|並びの違いで比較が難しい。階層順への復帰と自然順を統一する|
|41|41|P2|[#217](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/217) 同じ意味の言葉が、画面によって違う|—|1|用語の混在が判断を難しくする。日英の対訳を決めて画面と帳票に適用する|
|42|42|P2|[#220](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/220) 実績工数の入力と、計画との比較|#235・#197|3|計画超過を把握できない。実績工数の集計単位を決め詳細・概要・Excelを合わせる|
|43|43|P2|[#188](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/188) 画面の中の通知（ヘッダーのベルと、自分あての新着の一覧）|#207・#228|2|承認依頼の見落としを減らす。宛先判定を再利用し未読と個人設定を確認する|
|44|44|P2|[#226](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/226) 全案件をまたぐ検索|#238・#237|2|案件横断の探索を短縮する。閲覧権限で候補を絞ってから番号・名称を検索する|
|45|45|P2|[#224](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/224) Excel の表を貼り付けて、工程をまとめて追加する|#230|3|Excel入力の効率化に取込検証を流用する。誤りを登録前に行別に直せるようにする|
|46|46|P2|[#185](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/185) 工程の編集の「資源割当」の欄が狭く、所属つきの名前が折り返し、チェックボックスが縮む|—|1|長い所属名で割当先を選びにくい。氏名と所属を分けチェック欄を固定する|
|47|47|P2|[#184](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/184) 負荷のグラフの縦軸が全資源で共通のため、資源が多いと 1 人分の棒が低くて読めない|#236|3|小さな負荷が埋もれる。既知分を資源別の軸で表示し共通軸も残す|
|48|48|P2|[#186](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/186) マイビューの細かい点（開いた直後のエラー、2 列で表の右の列が見えない、アイコンがない）|—|1|初期エラーと列欠けが確認を妨げる。保存時検証と2列表示を修正する|
|49|49|P2|[#190](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/190) 遅れた理由の記録と集計|#240・#183|3|遅延原因の集計には一貫した遅延判定が要る。完了時の理由入力と集計をつなぐ|
|50|50|P2|[#219](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/219) 工程・案件の状態を設定で増やす|#241・#230|3|状態追加は既存集計に広く影響する。標準状態への対応と遷移制約を定め取込も再検証する|
|51|51|P3|[#194](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/194) 負荷が超えたときの移し先の候補|#229・#233・#236・#213・#228|4|誤った移し先の提案を防ぐ。固定日・依存・休暇を除外して移動後の負荷を再計算する|
|52|52|P3|[#195](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/195) 完了した案件を雛形にする|#242・#234・#213・#207|5|複製の欠陥を案件全体へ広げない。承認済み雛形の間隔・依存・割当を照合する|
|53|53|P3|[#193](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/193) タブレットでの現場入力|#183・#215・#220|4|共用端末の現場入力に必要な実績・利用者切替をそろえ、1024px以下で確認する|
|54|54|P3|[#191](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/191) 計画と実績の進み具合の推移グラフ|#197・#239|3|推移の基準が曖昧だと比較を誤る。承認版・集計の重みと実績履歴を確認する|
|55|55|P3|[#192](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/192) ガント・工程一覧の印刷（PDF）|#211・#217|5|紙面共有のため階層と用語の確定後に1000工程の改ページを検証する|
|56|56|P3|[#189](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/189) 工程ごとのコメント（やりとりと、相手を指定した通知）|#188|3|通知経路を共用して返信と宛先指定を実装し、編集権限を確認する|
|57|57|P3|[#225](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/225) 画面のヘルプと用語の説明|#217・#219|4|用語や状態の変更による書き直しを避け、日英の画面別説明を整える|
|58|58|P3|[#222](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/222) ガントのバーの色を条件で決める|#240・#219|4|遅れ判定と状態が固まってから条件色と凡例を追加する|
|59|59|P3|[#216](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/216) 細かい表示の修正（左右分割の工程名が「基本…」までしか見えない・ブラウザーのタブ名が全画面で同じ）|#217・#211|5|表示の識別性を上げる。階層表示に合わせ工程名の幅と日英タブ名を調整する|
|60|60|P3|[#187](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/187) 1024px の横断画面で、「期間開始」と「期間終了」の欄の幅がそろわない|—|1|影響が1024pxの欄幅に限られる。更新ボタンの同一行を維持してそろえる|

## 仕様と実装の照合

- [スタブの承認処理](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/blob/219e822/src/Web/src/shared/api/stub.ts#L3172-L3181) は承認・差し戻しの分岐前に案件版を照合する。#228 では申請自体の版・状態・権限チェックを残す。
- [先行工程の追加](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/blob/219e822/src/Web/src/shared/api/stub.ts#L2934-L2947) は変更前の依存一覧から組み立てている。#234 は複数件の追加後に関係種別・ラグも確認する。
- [要求仕様書](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/tree/219e822/docs/request-specification) の IO-002 は親子・依存関係を含む。#221 の6項目だけでは AT-18 の日付逆転・循環依存の検査が明確でないため、別途受入時に照合する。
- [README](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/blob/219e822/README.md) によると本番認証・業務バックエンド・DBは後続実装。#207・#215・#223 のスタブ検証後も、本番側で権限・セッション失効・監査記録の保護を再確認する。今回の分析では実機での再現試験は行っていない。
