# 表・列幅・ツリー・ガント

## 概要

`DataTable`・`ColumnPicker`・`Timeline` を使う画面の規則。列の幅や固定、階層の字下げ、ガントの時間軸とスクロール境界で、文字の切れやはみ出しが繰り返し起きている。仕様の数値は [DESIGN.md](../../../../src/Web/DESIGN.md) の「表・ツリー表」「ガントの全表示モード」に従う。

| 観点 | 規則の要点 |
| --- | --- |
| 列幅 | 列の種類（コード・名前・日付・数値・状態）で最小幅を決め、余りは `grow` 列へ |
| 固定列 | 識別列は左、主操作列は右に固定し、他の列を隠さない |
| ツリー | 1 階層ごとに一定幅で字下げし、列を狭めても階層を判別できる |
| ガント | 時間軸を固定し、スクロール境界から描画をはみ出させない |

---

## 1. 表の構成

- 表は `DataTable` で作る。縞表示、固定見出し、選択・ホバー・フォーカスの区別を各画面で作り直さない。
- 列定義に列の種類を指定し、最小幅は種類で決める（コード 72px、名前 120px、日付 88px、数値 64px、状態 80px）。ページごとに幅を直接書かない（[#45](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/45)）。
- 画面が広いときの余った幅は名前などの `grow` 列に割り当てる。識別列の手前に大きな空白を作らない（[#34](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/34)）。
- 数値列は見出し・セル・並び替えボタンまで右寄せにする。値が `null` になりうる列も数値列として扱う（[#92](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/92)、[PR #111](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/pull/111#discussion_r4820256783)）。
- すべての表で列幅をドラッグとキーボードで変更でき、合計が画面より広い場合は列を詰めずに横スクロールにする（[#59](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/59)）。列幅は `tableId` ごとに個人設定へ保存する。
- 並び替えボタンなど見出し内の操作は、押せる大きさを保つ（[#47](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/47)）。並び替えの状態は `aria-sort` で示す（[#64](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/64)）。
- 大量のデータはページングか行仮想化で扱う。全件表示を追加するときは DOM の量と整形処理の量を見積もる（[PR #135](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/pull/135#discussion_r4822645291)）。

## 2. 固定列と文字の省略

- 識別列（工程番号と工程名、案件名と案件番号）は左に、主操作列は右に固定する。固定した操作列で日付などの列を隠さず、識別列と日付を同時に見られるようにする（[#91](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/91)）。
- 名前を省略するときは `TruncatedText` を使い、ポインター・フォーカス・タップで全文を確認できるようにする。名前の先頭を切らない（[#97](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/97)）。
- 数値は省略記号で切らない。「10…」のように値が読めない表示にしない（[#38](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/38)）。収まらない値は上限表示にし、正確な値を読み上げ名とツールチップで示す。

## 3. ツリー表の字下げ

- 同じ階層の名前の開始位置は、開閉ボタンの有無にかかわらずそろえる。1 階層ごとに 16px 右へずらし、子工程が親より左に出ないようにする（[#35](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/35)）。
- 列を最小幅まで狭めても、字下げの差をなくさない。深い階層でも名前の一部が見えるようにする（[#117](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/117)、[#138](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/138)）。

## 4. 表示列の選択

- 表示列は `ColumnPicker`（チェック付きの一覧）で選ぶ。画面ごとに別の選び方を作らない（[#69](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/69)）。
- 外せない列は押せない状態にし、理由を表示する。列を外して戻したときは、元の位置に戻す（[#98](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/98)）。
- 保存の順序と失敗時の扱いは [state-and-data.md](state-and-data.md) に従う。

## 5. ガント・タイムライン

- 工程・WBS・負荷は共通の `Timeline` で作る。時間軸は上に固定し、本体を縦横にスクロールさせる。
- 横スクロール時に、バー・実績線・曜日の文字などが左側の表や見出しの上にはみ出さないようにする（[#9](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/9)、[#52](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/52)、[#62](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/62)）。
- 尺度や週の表示を切り替えても、ツールバーの高さと左の列の幅を変えない（[#90](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/90)、[#116](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/116)）。
- 左右分割では、行の情報は左の一覧だけに表示し、ガント側に同じ列を重ねない。両ペインの行の高さと見出しの高さをそろえる（[#39](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/39)）。
- バーの色や種別アイコンは、最新のマスタ設定と実データの識別子から決める。個別色がない場合の既定色も確認する（[PR #136](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/pull/136#discussion_r4822587616)）。
- 値を計算できない状態でも、重要な異常（能力 0 で需要がある、など）を空白にしない（[PR #137](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/pull/137#discussion_r4822834108)）。

## 6. 確認項目

- [ ] 列を最小幅にしたとき、名前の先頭、階層の字下げ、数値が読めるか。
- [ ] 画面が広いとき、識別列の前に空白ができず、余りが `grow` 列に回るか。
- [ ] 横スクロールの左端・右端で、固定列が他の列や描画を隠していないか。
- [ ] ガントの日・週・月の各尺度で横スクロールし、見出しや左の表の上に描画がはみ出さないか。
- [ ] 一覧とガントを並べたとき、行と選択状態がずれないか。
