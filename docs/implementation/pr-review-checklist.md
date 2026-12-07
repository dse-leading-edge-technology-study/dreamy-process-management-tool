# PR レビュー指摘チェックリスト

## 概要

実装者が変更後にセルフレビューするとき、変更に関係する項目を確認するためのチェックリスト。過去の PR で指摘された不具合を、再利用できる確認項目にまとめている。項目はすべての変更に一律に適用せず、変更する機能と利用条件に合わせて選ぶ。

2026 年 12 月 7 日に GitHub の PR インラインレビューコメントを確認した。対象はコメントのある PR #22〜#105 の 21 PR、コメントと返信の合計 283 件。件数には修正報告も含まれるため、不具合の件数ではない。以下には複数 PR に共通する観点のほか、同じ PR 内で複数回指摘された観点も含めている。

## 使い方

1. 実装後、変更差分と関連する呼び出し元を確認し、該当する項目を選ぶ。
2. 正常系に加え、項目に示した境界条件や失敗時の挙動を確認する。必要な場合は、再現するテストを追加する。
3. 問題があれば修正し、確認をやり直す。実行できなかった確認は完了報告に明記する。

## 保存と競合

- [ ] 編集開始時の値と version を保存の基準にしているか。編集中の再取得によって、古い入力を新しい version で保存し、他の変更を上書きしないか。
- [ ] 自分が変更していない項目を、古い値で上書きしないか。競合時の再取得や再試行が失敗しても、入力内容とエラーを確認できるか。
- [ ] 保存中の連続操作や画面遷移で、後から選んだ値や保存待ちの変更が失われないか。保存完了時に、別の対象やダイアログを閉じたり更新したりしないか。

事例: [編集時の version（#24）](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/pull/24#discussion_r4763145532)、[下書きの version（#51）](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/pull/51#discussion_r4778296380)、[画面遷移と保存待ち（#88）](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/pull/88#discussion_r4795934223)、[未変更項目の上書き（#105）](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/pull/105#discussion_r4819781295)。

## 画面と対象の切り替え

- [ ] 案件や URL の切り替え、ブラウザーの戻る・進む、認証状態の変更後に、表示・下書き・送信先が現在の対象と一致するか。
- [ ] ダイアログを閉じるすべての経路で、未保存の変更を適切に扱うか。非同期処理の完了が、切り替え後の画面に作用しないか。

事例: [保存中のダイアログ切り替え（#24）](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/pull/24#discussion_r4763145582)、[案件切り替え後の詳細表示（#30）](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/pull/30#discussion_r4764463199)、[サインイン後の再取得（#51）](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/pull/51#discussion_r4778563745)。

## 一覧の取得と絞り込み

- [ ] 複数ページにまたがるデータでも、必要な結果が欠けないか。大量データで不要な全件取得や、行ごとの追加問い合わせが発生しないか。
- [ ] 読み込み中・取得失敗・空結果を区別し、失敗時に再試行できるか。取得失敗を空一覧として扱っていないか。
- [ ] 選択値は表示名ではなく対象を一意に識別できる値を使っているか。同名の候補や、削除済みの対象にひも付く履歴も、要件と権限に沿って検索できるか。

事例: [取得範囲（#24）](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/pull/24#discussion_r4763404836)、[取得失敗の表示（#24）](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/pull/24#discussion_r4763145691)、[二重走査（#26）](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/pull/26#discussion_r4763139098)、[行ごとの問い合わせ（#57）](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/pull/57#discussion_r4779906916)、[削除済み工程の警告（#22）](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/pull/22#discussion_r4754555097)、[同名候補（#26）](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/pull/26#discussion_r4763139141)。

## 入力と検証

- [ ] 表示中の入力、解析結果、送信値が一致するか。不正な日付や空白だけの必須入力を、空値や別の値として送信していないか。
- [ ] 日付範囲の逆転や存在しない日付を検出できるか。独自の保存処理でも検証が実行され、リセットや外部値の変更時に古い入力が残らないか。

事例: [不正日付の送信（#25）](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/pull/25#discussion_r4763125312)、[保存処理での検証（#25）](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/pull/25#discussion_r4763407273)、[入力のリセット（#25）](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/pull/25#discussion_r4763125385)、[空白の必須入力（#25）](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/pull/25#discussion_r4763407356)。

## 表示と操作

- [ ] 狭い画面、スクロール領域の端、ダークテーマでも、操作や情報、フォーカス表示が隠れないか。
- [ ] 一覧とガントなど、同じデータを並べて表示する領域で行や選択状態がずれないか。
- [ ] メニューやダイアログをキーボードで操作でき、閉じた後のフォーカスが適切な場所に戻るか。

事例: [スクロール領域内の操作（#23）](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/pull/23#discussion_r4763126115)、[一覧とガントの行ずれ（#28）](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/pull/28#discussion_r4764308566)、[フォーカス表示の欠け（#55）](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/pull/55#discussion_r4779275534)、[メニューを閉じた後のフォーカス（#56）](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/pull/56#discussion_r4779746056)。

各リンク先には修正方法の提案も含まれる。提案された手段をそのまま適用するのではなく、指摘された条件と期待される挙動を、変更箇所に照らして確認する。
