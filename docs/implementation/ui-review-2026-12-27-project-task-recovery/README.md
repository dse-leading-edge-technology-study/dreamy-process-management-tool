# 案件・WBSの削除と復元

Aspire の Web を Chromium で確認した。案件一覧とWBSで対象を1件選び、その他の操作から削除を選ぶ。削除前の確認には番号と名称を出し、実行前に最新の影響件数と版を照合する。

- 案件に工程5件・WBSタスク5件を表示。初期設定では削除不可の理由が表示され、削除ボタンを押せない。
- WBSで下位タスク4件・関連工程1件を表示。参照があるタスクの削除はできない。
- 新しく作った案件・タスクをそれぞれ削除し、再読み込み後に削除済み一覧で検索して復元した。再び読み込んでも一覧に残る。
- 日本語のライト表示（1440 × 820、1024 × 768）、英語のダーク表示（1024 × 680）で確認。版方針で削除の可否を切り替える選択肢も確認した。

再現用テストは `src/Web/e2e/recover-projects-tasks.spec.ts`。

![block-project](images/block-project.png)

![restore-project](images/restore-project.png)

![block-wbs](images/block-wbs.png)

![restore-wbs](images/restore-wbs.png)

![block-project-en](images/block-project-en.png)

## 工程番号の再使用と復元

案件を削除している間に、別の案件で同じ工程番号が使われた場合を確認しました。全案件の工程番号の重複を禁止した場合だけ、復元対象の番号と解消方法を示し、案件と工程を一括で復元するボタンを無効にします。別の案件の名称や工程の内容は表示しません。

![restore-project-conflict](images/restore-project-conflict.png)
