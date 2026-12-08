# サーバー状態・URL・個人設定の保存

## 概要

画面が持つ状態と、サーバーとのやり取りに関する規則。UI の見た目に直結する不具合（古い表示が残る、選んだ表示列が戻る、競合エラーが出る）の多くは、状態の持ち方と保存の順序が原因である。状態の所有者は [DESIGN.md](../../../../src/Web/DESIGN.md) の「4. 状態と API 境界」に従い、保存と競合の確認は [PR レビュー指摘チェックリスト](../../../../docs/implementation/pr-review-checklist.md)の「保存と競合」「画面と対象の切り替え」を併用する。

| 状態 | 置き場所 |
| --- | --- |
| サーバーのデータ | TanStack Query（条件を query key に含める） |
| 共有できる絞り込み条件、対象の固定 ID | URL |
| 未適用の検索条件、編集中の値 | フォーム |
| 選択、表示モード、期間、スクロール位置 | 作業画面 |
| 表示列、列幅、ビュー、言語、テーマ | 個人設定 |

---

## 1. 取得と再取得

- サーバーのデータは `src\Web\src\shared\api` の Hook から取得する。UI に案件・工程・集計値を直接書かない。
- 書き込み後の再取得には `invalidateFresh(client, filters)` を使う。`queryClient.invalidateQueries` の直接呼び出しは ESLint で禁止している（`src\Web\eslint.config.js`）。
- 「更新」は、表示中の集計だけでなく、その対象を決める元データ（案件、資源の階層など）も取り直す。元データの取得に失敗したら、古い ID や親子関係のまま集計を続けない（[PR #137](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/pull/137#discussion_r4823435530)）。
- 選択値や表示の照合には、表示名ではなく固定 ID を使う。工程種別の色などは、最新のマスタと実データの識別子で決める。
- 行ごとの追加問い合わせや、不要な全件取得をしない（[#103](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/103)）。

## 2. URL と画面内の状態

- URL の条件が変わったら（ブラウザーの戻る・進むを含む）、画面内の選択、内訳、ツールチップも新しい条件に合わせる。URL と違う対象の詳細を残さない（[PR #137](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/pull/137#discussion_r4822834181)）。
- 一覧とガントの表示モードを切り替えても、遷移やデータの再取得をせず、案件、適用中の検索、選択、表示期間を保つ。

## 3. 個人設定の保存

- 個人設定（表示列、列幅、ビュー、概要の表示項目など）は同じ版で送るため、`QueryClient` ごとの順番待ち（`usePreferenceSaveQueue`）で 1 件ずつ送る。並行して送ると 412 の競合になる（[#99](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/99)）。
- 保存中の操作は捨てずに順番待ちにし、すぐ画面に反映する。順番待ちの保存は最後の選択だけを送る。
- 412 のときは個人設定を取り直してから、最新の版で送り直す。
- 保存に失敗したら、保存済みの状態に戻し、失敗した場所の近くに再試行を表示する。より新しい選択がある場合は、古い失敗を表示も再試行もしない。
- 初期値と同じ選択に戻したときは、保存済みの設定を消して初期値に従わせる。
- 利用者が切り替わったら、未保存の設定を破棄し、前の利用者の設定を引き継がない。

## 4. 確認項目

- [ ] 書き込み後の再取得に `invalidateFresh` を使っているか。
- [ ] 「更新」で、集計の元になるデータも取り直しているか。
- [ ] ブラウザーの戻る・進むの後に、選択や詳細の表示が URL と一致するか。
- [ ] 個人設定を続けて変更したり、別の設定を同時に保存したりしても、競合や選択の巻き戻りが起きないか。
- [ ] 保存の失敗時に、表示が保存済みの状態に戻り、再試行できるか。
