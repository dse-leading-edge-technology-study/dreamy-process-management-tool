# 画面の骨格・情報密度・スクロール

## 概要

画面の上部、作業領域、スクロール、画面幅に関する規則。業務アプリとして一画面に表示できる情報を増やし、操作部を一定の位置に置くことが目的である。詳細な仕様は [DESIGN.md](../../../../src/Web/DESIGN.md) の「2. シェルと代表レイアウト」「案件と全体機能のナビゲーション」に従う。

| 観点 | 規則の要点 |
| --- | --- |
| 情報密度 | 余白・カード・説明より、表とガントに高さを割り当てる |
| 上部の配置 | `ListPageHeader`・`FilterBar`・案件バーで全画面をそろえる |
| スクロール | 表やガントの内部だけをスクロールさせ、二重スクロールにしない |
| 画面幅 | 1024px・1280px・1440×749px で確認する |

---

## 1. 情報密度

- 余白、大きなカード、空の表、説明文でデータ領域を押し下げない。一覧の検索欄が大きく数行しか見えない（[#15](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/15)）、上部の固定表示が画面の 4 割を占める（[#43](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/43)）といった問題が繰り返し起きた。
- 対象がない表は枠を出さず、1 行の文で示す。概要の指標と要確認は 2 列に並べる（[#67](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/67)）。
- 案件名と画面名は、案件バーに 1 回ずつ表示する。案件内の画面に案件の切り替え欄を置かない（[#43](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/43)、[#66](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/66)）。
- 余白は `--space-*`、文字サイズは `--font-*`（5 段階）、操作部品の高さは `--control-standard`（32px）と `--control-compact`（24px）を使う（[#7](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/7)、[#46](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/46)）。表示密度の切り替えでは、余白と表の行高を変え、操作部品の高さは変えない。

## 2. 上部の配置とナビゲーション

- 一覧画面の上部は `ListPageHeader` と `FilterBar` で作る。左に絞り込み、右に操作を置き、操作は右から主操作（1 つ）、補助操作、再読込の順に並べる（[#44](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/44)）。画面ごとに独自の配置を作らない。
- 案件内の画面の主操作は案件バーの右端に置く。
- 左メニュー、上部タブ、画面内リンクで同じ移動先を重ねない。タブ名とページ見出しを一致させる（[#11](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/11)）。
- 画面の切り替えには `TabList`・`Tab`、絞り込みや表示モードの切り替えには `SegmentedControl` を使い、両者を混同しない（[#68](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/68)）。
- 操作部（検索、列設定、表示モード、主操作）は本文のスクロールの外に置く。表の行数や内容で操作部の位置や高さが変わらないようにする（[#116](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/116)）。

## 3. スクロール

- 表とガントは「画面の高さ − 上部」の高さを使い、内部で縦横にスクロールさせる。ページ全体は縦にスクロールさせない（[#65](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/65)、[#89](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/89)）。
- ページと表の二重スクロールを作らない。二重スクロールで表が 3 行しか見えなくなった例がある（[#48](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/48)）。
- 表の下に余白が残ったり、下が白く抜けたりしないことを確認する（[#89](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/89)）。
- 警告やエラーの一覧など、量が増える要素は高さを制限し、隣の表や操作部を押しつぶさない（[PR #137](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/pull/137#discussion_r4823078017)）。

## 4. 画面幅

| 幅 | 確認すること |
| --- | --- |
| 1440×749px | 表だけを表示する画面で 10 行以上見える |
| 1280px 未満 | サイドバーはアイコンだけで表示し、開くと本文に重なる。行の補助操作は `MoreMenu` にまとめる |
| 1024×768px | 表だけを表示する画面で 10 行以上見える。一覧上部は 2 行以内。右側の列や日付が切れない |

- 幅が足りないときは、操作を次の行へ送る。到達できる操作を減らさない（[#49](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/49)）。
- 長いドロップダウンの文字やツールバーが折り返して、高さが変わらないようにする（[#128](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/issues/128)）。

## 5. 確認項目

- [ ] 1440×749px と 1024×768px で、表の行数、上部の行数、右端の列を確認したか。
- [ ] ページ全体に縦スクロールが出ず、表やガントの内部だけがスクロールするか。
- [ ] 内容の量（行数、警告数、長い名前）が変わっても、操作部の位置と高さが変わらないか。
- [ ] 一覧上部の並び順と、主操作の数が規則どおりか。
- [ ] ダークテーマでも境界やフォーカスが見えるか。
