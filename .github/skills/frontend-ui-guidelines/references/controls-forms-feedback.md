# 共通部品・ボタン・フォーム・ダイアログ・エラー

## 概要

ボタン、入力欄、ダイアログ、エラーと状態の表示に関する規則。無効なボタンの理由、エラーの表示場所、ダイアログの戻り先で、同じ指摘が繰り返されている。部品の props と責務は [DESIGN.md](../../../../src/Web/DESIGN.md) の「3. React Aria と CSS Modules の部品契約」「文脈を保持するダイアログ」「4. 状態と API 境界」に従う。

| 観点 | 規則の要点 |
| --- | --- |
| 部品 | `src\Web\src\shared\ui` の部品とトークンを使い、ページで作り直さない |
| ボタン | 無効の理由を示し、取消・補助・主操作の順に並べる |
| ダイアログ | 未保存の入力を守り、閉じたら起動元へ戻る |
| エラーと状態 | 原因と項目に結び付け、状態ごとに表示を分ける |

---

## 1. 共通部品とトークン

- `Button`・`IconButton`・`Field`・`SelectField`・`ComboBoxField`・`Dialog`・`Drawer`・`ConfirmDialog`・`StatusBadge`・`EmptyState`・`ErrorState` などの共通部品を使う。見た目は variant で変え、意味・イベント・アクセシビリティの契約を変えない。
- 文字サイズは `--font-xs`〜`--font-xl` の 5 段階だけを使う。CSS の直接値はテスト（`typography.test.ts`）で検出される（[#46](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/46)）。
- ボタン・入力欄・選択欄は `--control-standard`、表内の小型ボタンは `--control-compact` を使う。
- 色はテーマのトークンを使い、ページ固有の色値を増やさない。状態は色だけでなく、文字やアイコンでも伝える。

## 2. ボタンと操作

- ボタンを無効にするときは、翻訳済みの具体的な理由を `disabledReason` に渡す（[#12](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/12)）。無効と有効で `Button` の外枠を作り直さず、ref とフォーカスの復帰を保つ。
- 削除などの危険操作は、一覧や詳細の目立つ位置に置かない。`MoreMenu` などにまとめ、確認を挟む（[#17](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/17)）。
- 操作ボタンは、画面・ダイアログ・行内編集のどれでも、左から取消（閉じる）、補助操作、主操作の順に並べる（[#64](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/64)）。
- 主操作は 1 画面に 1 つとし、移動にはボタンではなくリンクを使う。
- 処理中は `pending` で二重送信を防ぐ。

## 3. フォーム

- 項目は意味ごとにまとめ、ラベルを常に表示する。プレースホルダーをラベルの代わりにしない。並べ方は画面ごとに変えない（[#50](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/50)）。
- 日付は `Field type="date"` を使い、個人設定の日付形式で表示・入力する。送信値は常に `yyyy-MM-dd` とする（[#19](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/19)）。
- 選択肢は固定 ID・コードと表示名を分ける。選択肢の一覧に入力エラーの文言を混ぜない（[#114](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/114)）。
- 未設定と 0・false を区別する。表示中の入力、解析結果、送信値を一致させる（入力の検証は [PR レビュー指摘チェックリスト](../../../../docs/implementation/pr-review-checklist.md)の「入力と検証」も確認する）。
- 数値の表示は、個人設定の桁数と丸め方に従う。丸めは表示だけに適用し、浮動小数の誤差で値をずらさない（[#101](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/101)、[#119](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/119)）。
- 日付は計算用の値と表示用の値を分け、グラフ・警告・ツールチップでも個人設定の形式で表示する（[PR #137](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/pull/137#discussion_r4823609978)）。

## 4. ダイアログとドロワー

- 検索は画面内の `Drawer`、詳細・登録・編集・変更プレビューは背景を残す `Dialog` で開く。閉じたら元の画面と起動元のフォーカスに戻す。
- 取消や Esc で未保存の入力がある場合は、破棄を確認する。入力不備、競合、受付失敗、結果不明のときは閉じず、入力と次の操作を残す。
- ダイアログの中身（表やエラー）が下部のボタン欄に重ならないようにする（[#93](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/93)）。
- 親子のダイアログや非同期の応答をまたぐ場合は、完了した処理が今開いているダイアログに作用してよいかを確認する。古い取得結果で別のダイアログを閉じない（[PR #122](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/pull/122#discussion_r4821152788)）。
- 説明だけのダイアログで、実際の操作を代用しない。

## 5. エラーと状態の表示

- 初期、読込中、空、成功、失敗、保存中、承認待ち、競合、結果不明を区別する。取得失敗を空一覧として表示せず、`ErrorState` で再試行を示す。
- 原因の違うエラーを一つの文言にまとめない。409 などの競合も理由ごとに表示し、項目のエラーは該当する入力に結び付ける（[#120](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/120)、[PR #122](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/pull/122#discussion_r4821152754)）。
- エラーはダイアログの裏に隠れない位置に表示する（[#115](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/115)）。長いエラーは高さを制限し、操作ボタンを隠さない（[PR #134](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/pull/134#discussion_r4822569718)）。
- 警告や状態には、対象（どの案件・どの工程か）を示す（[#37](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/37)）。
- 成功を装う通知や、架空の説明を出さない。失敗を保存成功として表示しない。

## 6. 確認項目

- [ ] 無効なボタンすべてに、具体的な理由が表示されるか。
- [ ] ボタンの並び順が、取消・補助・主操作の順か。危険操作が目立つ位置にないか。
- [ ] 取得失敗・空・読込中が別々に表示され、失敗から再試行できるか。
- [ ] エラーが該当する入力に表示され、ダイアログの裏やボタンの下に隠れないか。
- [ ] ダイアログを閉じるすべての経路（取消・Esc・保存成功）で、入力とフォーカスが正しく扱われるか。
