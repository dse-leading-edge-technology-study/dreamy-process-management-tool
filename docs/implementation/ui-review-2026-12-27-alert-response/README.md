# 警告センターの確認

- Chromium の日本語、1440 × 749 で、初期表示時の横スクロールが 0 であること、対応状態が操作列に隠れないことを位置で確認した。
- 10件を選んで確認済みに変更し、対応担当者を指定した。「自分が担当」の初期表示を保存して再読み込みし、同じ10件を確認した。
- 1件に期限とメモを記入して再読み込みし、担当者名・期限・メモ・履歴の変更者と日時を確認した。
- 英語・ダークテーマの 1024 × 768 では、1件だけを選び、担当者を指定しても未確認のままであることを確認した。
- 列幅の変更、再読み込みでの復旧、初期値へのリセットも回帰テストした。

![alerts-initial](images/alerts-initial.png)

![alerts-bulk](images/alerts-bulk.png)

![alerts-history](images/alerts-history.png)

![alerts-english](images/alerts-english.png)
