# Excel 取込の画面確認

Chromium で実際の xlsx ファイルをアップロードし、以下の動作を確認しました。

- 日本語、1024 × 768。後続工程から参照される試験を削除する行には、確定前に 3 行目の操作エラーが出ます。ほかに有効な行がなければ確定できません。
- 英語、ダーク、1280 × 800。作成元の値を変えた場合、行番号と列名 Source が表示されます。
- 日本語、1440 × 749。更新した「Excel 組立」の進捗は 80%、追加した「Excel 検査」は 50% です。「自分の作業」でも担当工程の名称と進捗が一致します。

`src/Web/e2e/import-integrity.spec.ts` で再現できます。

![import-delete-blocked](images/import-delete-blocked.png)

![import-readonly-en](images/import-readonly-en.png)

![import-applied](images/import-applied.png)

![import-my-work](images/import-my-work.png)
