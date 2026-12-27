# 版管理の自動記録（#239）

Chromium の 1440 × 860 で「組立」の説明を8回保存しました。通常の一覧は基準版だけで、「自動の記録も表示」を選ぶと9件になり、変更者・工程番号・工程名・変更項目を確認できます。最新の版の詳細には、変更前後の説明が表示されます。チェックを外すと再び基準版だけになります。

タッチ操作の狭い画面でも既存の版情報の編集を確認しました。日本語と英語の表示、比較元の選択保持、理由、基準版への変更はコンポーネントとAPIのテストで確認しています。

![version-default](images/version-default.png)

![version-edits](images/version-edits.png)

![version-edit-detail](images/version-edit-detail.png)
