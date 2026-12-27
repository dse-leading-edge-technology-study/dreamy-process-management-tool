# 編集競合（#232）

Chromium 1440×749 の2タブで片方が工程名を、もう片方が進捗・計画工数を更新。比較表の表示は #243 のダイアログ修正を合わせて撮影した。再取得後に保存し、画面を開き直して3項目の反映を確認する。再現テストは `e2e/process-conflict.spec.ts`。

![edit-conflict](images/edit-conflict.png)
