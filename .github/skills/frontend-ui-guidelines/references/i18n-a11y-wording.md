# 日英表示・用語・アクセシビリティ・キーボード

## 概要

文言、用語、言語切り替え、キーボード操作、アクセシブルな名前の規則。英語表示に日本語が残る、用語が画面ごとに違う、Esc でメニューが閉じない、といった問題が繰り返し起きている。仕様は [DESIGN.md](../../../../src/Web/DESIGN.md) の「5. 日本語・英語とテーマ設定」と、DESIGN.md の各部品のキーボード操作の記述に従う。

| 観点 | 規則の要点 |
| --- | --- |
| 文言 | すべて言語リソースに置き、日英の両方を用意する |
| 用語 | 用語表（`glossary.ts`）の語と `{{project}}` などの置き換えを使う |
| 表現 | 開発者向けの言葉、内部コード、ID を画面に出さない |
| キーボード | Esc で閉じ、閉じたら起動元へフォーカスを戻す |
| 支援技術 | アクセシブルな名前と説明を、表示内容と一致させる |

---

## 1. 文言と日英表示

- メニュー、ラベル、ボタン、エラー、空状態、確認文、アクセシブルな名前、ツールチップは、機能ごとの名前空間（`registerNamespace`）に日英で登録する。コンポーネントに文字列を直接書かない。
- 英語表示で、列見出しや版名などに日本語や別の言語の文言を残さない（[#100](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/100)、[#118](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/118)）。データ由来の表示名も、表示言語の名前があればそれを使う。
- 英語は日本語より長くなる。英語表示でボタンや見出しが折り返したり、切れたりしないことを確認する（[#94](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/94)、[#128](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/128)）。
- 自由記述は自動翻訳しない。

## 2. 用語と表現

- 業務単位の名前は管理者が設定する。「案件」「プロジェクト」などの語を直接書かず、`{{project}}`・`{{Project}}` などの置き換えを使う。用語表で避ける語は `glossary.test.ts` で検出される（[#10](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/10)）。
- 同じ対象を画面によって別の名前で呼ばない。メニュー名、タブ名、ページ見出しをそろえる（[#11](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/11)）。
- 開発者向けの言葉（API、スタブ、内部コード、HTTP ステータス、固定 ID など）や確認用の操作を、利用者の画面に出さない（[#16](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/16)）。競合の通知にも内部コードや ID を表示しない。
- 製品画面に、デモの表示や設計・合意についての言及、不要な説明を置かない。ラベル、入力エラー、空状態、確認、失敗時の案内は表示する。

## 3. キーボード操作とフォーカス

- メニュー、ポップオーバー、ダイアログ、ツールチップは Esc で閉じる（[#41](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/41)）。閉じたら、起動したボタンへフォーカスを戻す。起動した行が消えた場合は、表見出しか対応する操作部へ戻す。
- メニューは矢印キー・Home・End で項目を移動し、Space・Enter で選択できるようにする。React Aria Components の部品を使えば、この契約を満たせる。
- フォーカスの表示を、スクロール領域の端や固定列で隠さない。ダークテーマでもフォーカスが見えるようにする。
- 高さを制限した内部スクロール領域（エラー一覧など）は、キーボードでもスクロールできるようにする（[PR #122](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/pull/122#discussion_r4821237288)）。
- セル内にフォーカスできる操作がない場合だけ、セル自体をタブ移動の対象にする。

## 4. アクセシブルな名前と状態

- アイコンだけのボタンには、翻訳済みの名前を付ける。
- アクセシブルな名前と説明を、表示内容と一致させる。表示モードや単位を切り替えたら、`aria-label` などにも正しい単位や集計元を反映する（[PR #137](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/pull/137#discussion_r4822959552)）。
- 無効な理由やエラーは、見える文字で示し、`aria-describedby` で対象に結び付ける。
- 保存中などの経過は `role="status"` で伝える。操作中の一覧に `aria-busy` を付けて、読み上げを遅らせない。
- 状態は色だけで伝えず、文字やアイコンを併用する。

## 5. 確認項目

- [ ] 英語表示に切り替え、追加・変更した文言がすべて英語になり、折り返しや切れがないか。
- [ ] 業務単位の名前を直接書かず、用語表の置き換えを使っているか。
- [ ] 開発者向けの言葉、内部コード、ID が画面に出ていないか。
- [ ] Tab と矢印キーだけで操作でき、Esc で閉じた後に起動元へフォーカスが戻るか。
- [ ] 表示と読み上げ名・説明が一致しているか。
